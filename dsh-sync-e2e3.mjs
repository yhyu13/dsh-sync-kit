// 三轮双实例测试：凭据合并（只通 *API_KEY）、cordis.patch.yml 模型块合并（非白名单块逐字节不动）。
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

async function boot(label) {
  const home = mkdtempSync(join(tmpdir(), `dshsync3-${label}-`))
  const stateDir = join(home, 'dsh-sync')
  mkdirSync(join(home, 'profiles', 'desktop'), { recursive: true })
  mkdirSync(stateDir, { recursive: true })
  const identity = await new Identity({ stateDir, name: `T3-${label}` }).load()
  const engine = new SyncEngine({
    home, profile: 'desktop', stateDir, identity,
    config: { discovery: false, autoCycle: false, listenPort: 0, sets: ['credentials', 'profile'] },
    logger: quiet,
  })
  await engine.start()
  return { home, stateDir, identity, engine }
}

const A = await boot('A')
const B = await boot('B')

const aP = await A.engine.probe({ host: '127.0.0.1', port: B.engine.port })
const bP = await B.engine.probe({ host: '127.0.0.1', port: A.engine.port })
await A.identity.trustPeer({ deviceId: aP.hello.deviceId, name: aP.hello.name, publicKey: aP.hello.publicKey, group: aP.hello.group, sas: aP.sas })
await B.identity.trustPeer({ deviceId: bP.hello.deviceId, name: bP.hello.name, publicKey: bP.hello.publicKey, group: bP.hello.group, sas: bP.sas })
const peerA = { deviceId: bP.hello.deviceId, host: '127.0.0.1', port: A.engine.port }

// ---------- 凭据 ----------
const credA = ['version: 1', 'records: {}', 'refs:', '  DEEPSEEK_API_KEY: sk-from-A', '  GITHUB_TOKEN: ghp-should-not-cross', ''].join('\n')
const credB = ['version: 1', 'records: {}', 'refs:', '  MOONSHOT_API_KEY: sk-from-B', '  SESSION_TOKEN: sess-should-stay', ''].join('\n')
writeFileSync(join(A.home, '.credentials.yaml'), credA)
writeFileSync(join(B.home, '.credentials.yaml'), credB)
await sleep(2500)

await A.engine.refreshIndex(); await B.engine.refreshIndex()
const r1 = await B.engine.syncPeer(peerA)
const merged = readFileSync(join(B.home, '.credentials.yaml'), 'utf8')
check('凭据：对端的 API_KEY 被并入本机', merged.includes('DEEPSEEK_API_KEY: sk-from-A'), JSON.stringify({ merged: r1.merged, errors: r1.errors }))
check('凭据：本机自己的 API_KEY 保留', merged.includes('MOONSHOT_API_KEY: sk-from-B'))
check('凭据：非 API_KEY 的对端条目不被复制', !merged.includes('GITHUB_TOKEN'))
check('凭据：本机的非 API_KEY 条目原样保留', merged.includes('SESSION_TOKEN: sess-should-stay'))
check('凭据：records 段未被替换', merged.includes('records: {}'))

// ---------- 模型块 ----------
const machineBlock = [
  '- id: npu-local',
  '  name: "@deepseek-ai/dsh-npu-local"',
  '  config:',
  '    endpoint: http://192.168.1.80:8000/v1',
  '',
].join('\n')
const modelBlockA = [
  '- id: dsh-llm-deepseek',
  '  name: "@deepseek-ai/dsh-llm-deepseek"',
  '  config:',
  '    model: deepseek-from-A',
  '',
].join('\n')
const machineBlockB = [
  '- id: npu-local',
  '  name: "@deepseek-ai/dsh-npu-local"',
  '  config:',
  '    endpoint: http://127.0.0.1:9999/v1',
  '',
].join('\n')

writeFileSync(join(A.home, 'profiles', 'desktop', 'cordis.patch.yml'), machineBlock + modelBlockA)
writeFileSync(join(B.home, 'profiles', 'desktop', 'cordis.patch.yml'), machineBlockB)
await sleep(2500)

await A.engine.refreshIndex(); await B.engine.refreshIndex()
const r2 = await B.engine.syncPeer(peerA)
const patch = readFileSync(join(B.home, 'profiles', 'desktop', 'cordis.patch.yml'), 'utf8')
check('模型块：本机缺少的白名单块被采用', patch.includes('model: deepseek-from-A'), JSON.stringify({ merged: r2.merged, errors: r2.errors }))
check('模型块：本机的机器相关块逐字节不变', patch.includes('endpoint: http://127.0.0.1:9999/v1'))
check('模型块：没有把对端的机器地址带进来', !patch.includes('192.168.1.80'))
check('模型块：两个块都还在', patch.includes('npu-local') && patch.includes('dsh-llm-deepseek'))

await A.engine.stop()
await B.engine.stop()

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length === 0 ? 0 : 1)
