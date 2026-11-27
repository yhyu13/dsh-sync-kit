// 四轮测试：走真实发现与配对面板链路（pairStart / pairConfirm），再用发现到的地址同步。
// 发现端口用 47991，避免和正在运行的真实 DSH 实例（47821）互相干扰。
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const { homedir } = await import('node:os')
const { pathToFileURL } = await import('node:url')
// 插件安装位置按当前用户解析，可用 DSH_SYNC_PKG / DSH_PROFILE 覆盖，避免写死某台机器的绝对路径。
// DSH_SYNC_PKG 指包根目录或它的 src 目录都可以，两种写法都能跑。
const PKG_ROOT = process.env.DSH_SYNC_PKG || join(homedir(), '.dsh', 'profiles', process.env.DSH_PROFILE || 'desktop', 'node_modules', 'dsh-plugin-dsh-sync')
const PKG_DIR = existsSync(join(PKG_ROOT, 'src')) ? join(PKG_ROOT, 'src') : PKG_ROOT
const PKG = pathToFileURL(PKG_DIR).href.replace(/\/?$/, '/')
const { SyncEngine } = await import(PKG + 'engine.js')
const { Identity } = await import(PKG + 'identity.js')

const quiet = { info() {}, warn() {}, error() {} }
const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const DISCOVERY_PORT = 47991

async function boot(label) {
  const home = mkdtempSync(join(tmpdir(), `dshsync4-${label}-`))
  const stateDir = join(home, 'dsh-sync')
  mkdirSync(join(home, 'storages'), { recursive: true })
  mkdirSync(stateDir, { recursive: true })
  const identity = await new Identity({ stateDir, name: `T4-${label}` }).load()
  const engine = new SyncEngine({
    home, profile: 'desktop', stateDir, identity,
    config: { discovery: true, discoveryPort: DISCOVERY_PORT, autoCycle: false, listenPort: 0, sets: ['storages'] },
    logger: quiet,
  })
  await engine.start()
  return { home, stateDir, identity, engine }
}

const A = await boot('A')
const B = await boot('B')

// 等待互相发现（组播 + 广播，最多 15 秒）
async function waitForPeer(engine, deviceId, timeoutMs = 15000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const found = engine.discovery.list().find((p) => p.deviceId === deviceId)
    if (found) return found
    await sleep(500)
  }
  return null
}

const aSeesB = await waitForPeer(A.engine, B.identity.deviceId)
const bSeesA = await waitForPeer(B.engine, A.identity.deviceId)
check('发现：A 看到 B', Boolean(aSeesB), aSeesB ? `${aSeesB.name} ${aSeesB.host}:${aSeesB.port}` : 'timeout')
check('发现：B 看到 A', Boolean(bSeesA), bSeesA ? `${bSeesA.name} ${bSeesA.host}:${bSeesA.port}` : 'timeout')

if (!aSeesB || !bSeesA) {
  console.log('\n发现失败，后续无法继续')
  await A.engine.stop(); await B.engine.stop()
  process.exit(1)
}

// 面板「配对」按钮背后的调用
const pA = await A.engine.pairStart(B.identity.deviceId)
const pB = await B.engine.pairStart(A.identity.deviceId)
check('配对：两端都拿到 6 位校验码', /^\d{6}$/.test(pA.sas) && /^\d{6}$/.test(pB.sas), `${pA.sas} / ${pB.sas}`)
check('配对：两端校验码一致', pA.sas === pB.sas)

// 面板「确认配对」按钮背后的调用
await A.engine.pairConfirm(B.identity.deviceId)
await B.engine.pairConfirm(A.identity.deviceId)
check('配对：A 信任库写入 B', A.identity.getPeer(B.identity.deviceId)?.deviceId === B.identity.deviceId)
check('配对：B 信任库写入 A', B.identity.getPeer(A.identity.deviceId)?.deviceId === A.identity.deviceId)
check('配对：配对后角色已锁定', A.engine.settings.roleLocked === true)

// 用「发现到的」地址同步，而不是手搓 host/port
const peerAFromB = B.engine.discovery.list().find((p) => p.deviceId === A.identity.deviceId)
writeFileSync(join(A.home, 'storages', 'schedule.json'), '{"via":"discovery"}')
await A.engine.refreshIndex(); await B.engine.refreshIndex()
const r = await B.engine.syncPeer(peerAFromB)
check('同步：通过发现地址拉到文件', existsSync(join(B.home, 'storages', 'schedule.json')) && readFileSync(join(B.home, 'storages', 'schedule.json'), 'utf8') === '{"via":"discovery"}', JSON.stringify({ pulled: r.pulled, errors: r.errors }))

// 未配对设备仍应被拒（第三台加入同一发现端口）
const C = await boot('C')
const peerAForC = (await waitForPeer(C.engine, A.identity.deviceId)) || { deviceId: A.identity.deviceId, host: '127.0.0.1', port: A.engine.port }
const rC = await C.engine.syncPeer(peerAForC)
check('同步：未配对的第三台被拒', rC.pulled === 0 && rC.errors.length > 0, JSON.stringify(rC.errors))
await C.engine.stop()

await A.engine.stop()
await B.engine.stop()

const failed = results.filter((x) => !x.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length === 0 ? 0 : 1)
