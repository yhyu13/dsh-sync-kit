// 双实例本地同步测试：配对 SAS 一致性 → 文件下发 → 改动回流 → 删除传播 → 未配对拒绝。
// 引擎是拉取式的：缺文件的一方主动 syncPeer。
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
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

async function boot(label) {
  const home = mkdtempSync(join(tmpdir(), `dshsync-${label}-`))
  const stateDir = join(home, 'dsh-sync')
  mkdirSync(join(home, 'storages'), { recursive: true })
  mkdirSync(join(home, 'sessions'), { recursive: true })
  mkdirSync(join(home, 'profiles', 'desktop'), { recursive: true })
  mkdirSync(stateDir, { recursive: true })
  const identity = await new Identity({ stateDir, name: `TEST-${label}` }).load()
  const engine = new SyncEngine({
    home, profile: 'desktop', stateDir, identity,
    config: { discovery: false, autoCycle: false, listenPort: 0, sets: ['storages'] },
    logger: quiet,
  })
  await engine.start()
  return { home, stateDir, identity, engine }
}

const A = await boot('A')
const B = await boot('B')
check('两个实例各自监听独立端口', A.engine.port !== B.engine.port, `A=${A.engine.port} B=${B.engine.port}`)

// aProbe.hello 描述 B；bProbe.hello 描述 A。
const aProbe = await A.engine.probe({ host: '127.0.0.1', port: B.engine.port })
const bProbe = await B.engine.probe({ host: '127.0.0.1', port: A.engine.port })
check('双向 probe 返回 6 位 SAS', /^\d{6}$/.test(aProbe.sas || '') && /^\d{6}$/.test(bProbe.sas || ''), `${aProbe.sas} / ${bProbe.sas}`)
check('两端 SAS 一致（防中间人的核心）', aProbe.sas === bProbe.sas)

await A.identity.trustPeer({ deviceId: aProbe.hello.deviceId, name: aProbe.hello.name, publicKey: aProbe.hello.publicKey, group: aProbe.hello.group, sas: aProbe.sas })
await B.identity.trustPeer({ deviceId: bProbe.hello.deviceId, name: bProbe.hello.name, publicKey: bProbe.hello.publicKey, group: bProbe.hello.group, sas: bProbe.sas })
check('两端信任库已写入对端',
  A.identity.getPeer(aProbe.hello.deviceId)?.deviceId === aProbe.hello.deviceId &&
  B.identity.getPeer(bProbe.hello.deviceId)?.deviceId === bProbe.hello.deviceId)

const peerB = { deviceId: aProbe.hello.deviceId, host: '127.0.0.1', port: B.engine.port }
const peerA = { deviceId: bProbe.hello.deviceId, host: '127.0.0.1', port: A.engine.port }

const payload = JSON.stringify({ hello: 'sync-test', n: 42 })
writeFileSync(join(A.home, 'storages', 'schedule.json'), payload)
const r1 = await B.engine.syncPeer(peerA)
const landed = join(B.home, 'storages', 'schedule.json')
check('B 从 A 拉到新文件', existsSync(landed), JSON.stringify({ pulled: r1.pulled, bytes: r1.bytes, errors: r1.errors }))
check('拉到内容逐字节一致', existsSync(landed) && readFileSync(landed, 'utf8') === payload)

// 关键：写完之后必须等过 stableAfterMs(2000ms)，否则索引沿用旧条目，属设计内行为。
const payload2 = JSON.stringify({ hello: 'edited-on-B', n: 7 })
writeFileSync(join(B.home, 'storages', 'schedule.json'), payload2)
await sleep(2500)
const r2 = await A.engine.syncPeer(peerB)
check('A 从 B 拉回改动', readFileSync(join(A.home, 'storages', 'schedule.json'), 'utf8') === payload2, JSON.stringify({ pulled: r2.pulled, errors: r2.errors }))

// 删除传播的前置条件：对端要有一条与墓碑内容一致的水位。
// 所以先让 B 同步一次（此时两边一致，只更新水位），再让 A 删除。
await B.engine.syncPeer(peerA)

rmSync(join(A.home, 'storages', 'schedule.json'))
await sleep(2500)
const r3 = await B.engine.syncPeer(peerA)
check('删除传播到 B', !existsSync(join(B.home, 'storages', 'schedule.json')), JSON.stringify({ deleted: r3.deleted, errors: r3.errors }))

// 未配对设备：syncPeer 不抛错，把拒绝记在 result.errors
const C = await boot('C')
const rC = await C.engine.syncPeer(peerA)
check('未配对设备被拒绝', rC.pulled === 0 && rC.errors.length > 0, JSON.stringify(rC.errors))
await C.engine.stop()

await A.engine.stop()
await B.engine.stop()

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length === 0 ? 0 : 1)
