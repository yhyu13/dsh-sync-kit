// 二轮双实例测试：会话追加合并、会话分叉落冲突、工作区结构合并。
// 仍然完全隔离：临时 home、随机端口、关闭发现、autoCycle:false。
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, appendFileSync } from 'node:fs'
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
  const home = mkdtempSync(join(tmpdir(), `dshsync2-${label}-`))
  const stateDir = join(home, 'dsh-sync')
  mkdirSync(join(home, 'sessions'), { recursive: true })
  mkdirSync(join(home, 'storages'), { recursive: true })
  mkdirSync(stateDir, { recursive: true })
  const identity = await new Identity({ stateDir, name: `T2-${label}` }).load()
  const engine = new SyncEngine({
    home, profile: 'desktop', stateDir, identity,
    config: { discovery: false, autoCycle: false, listenPort: 0, sets: ['sessions', 'workspace'] },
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
const peerB = { deviceId: aP.hello.deviceId, host: '127.0.0.1', port: B.engine.port }

// ---------- 会话 ----------
const sessRel = 'proj/sess1/session.v1.jsonl.zstd'
const sessA = join(A.home, 'sessions', 'proj', 'sess1', 'session.v1.jsonl.zstd')
const sessB = join(B.home, 'sessions', 'proj', 'sess1', 'session.v1.jsonl.zstd')
mkdirSync(join(A.home, 'sessions', 'proj', 'sess1'), { recursive: true })
writeFileSync(sessA, 'FRAME1\n')
await sleep(2500)

const r1 = await B.engine.syncPeer(peerA)
check('会话：B 拉取新会话文件', existsSync(sessB) && readFileSync(sessB, 'utf8') === 'FRAME1\n', JSON.stringify({ pulled: r1.pulled, errors: r1.errors }))

// 追加：A 在尾部续写，B 应只接尾部字节
appendFileSync(sessA, 'FRAME2\n')
await sleep(2500)
const sizeBefore = existsSync(sessB) ? readFileSync(sessB).length : 0
const r2 = await B.engine.syncPeer(peerA)
const after = readFileSync(sessB, 'utf8')
check('会话：尾部追加合并且内容一致', after === 'FRAME1\nFRAME2\n', JSON.stringify({ pulled: r2.pulled, bytes: r2.bytes, errors: r2.errors }))
check('会话：只增加尾部字节（不是整份重写）', readFileSync(sessB).length - sizeBefore === 'FRAME2\n'.length, `${sizeBefore} -> ${readFileSync(sessB).length}`)

// 分叉：两端在相同基线上各写不同内容，长度相同
mkdirSync(join(B.home, 'sessions', 'proj', 'sess1'), { recursive: true })
appendFileSync(sessA, 'AAAA\n')          // A: FRAME1 FRAME2 AAAA
appendFileSync(sessB, 'BBBB\n')          // B: FRAME1 FRAME2 BBBB
await sleep(2500)
const bBefore = readFileSync(sessB, 'utf8')
const r3 = await B.engine.syncPeer(peerA)
const bAfter = readFileSync(sessB, 'utf8')
const conflictDir = join(B.home, 'sessions', 'proj', 'sess1', 'conflicts')
const parked = existsSync(conflictDir) ? readdirSync(conflictDir) : []
check('会话分叉：本机文件一个字节不改', bAfter === bBefore, `${JSON.stringify(bBefore)} -> ${JSON.stringify(bAfter)}`)
check('会话分叉：对端整份存入 conflicts/', parked.length === 1, JSON.stringify(parked))
check('会话分叉：结果记为冲突', r3.conflicts === 1, JSON.stringify({ conflicts: r3.conflicts, errors: r3.errors }))
if (parked.length === 1) {
  const saved = readFileSync(join(conflictDir, parked[0]), 'utf8')
  check('冲突副本内容等于对端版本', saved === 'FRAME1\nFRAME2\nAAAA\n', JSON.stringify(saved))
}

// ---------- 工作区 ----------
const wsA = { global: { initialized: true, workspaceIds: ['w1'], archivedSessionIds: ['s-a'], pinnedSessionIds: [] }, tables: { workspaces: { w1: { id: 'w1', title: 'A 的工作区', sessionIds: ['x1'], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z' } } }, defaultWorkspaceId: 'w1' }
const wsB = { global: { initialized: true, workspaceIds: ['w2'], archivedSessionIds: ['s-b'], pinnedSessionIds: ['p-b'] }, tables: { workspaces: { w2: { id: 'w2', title: 'B 的工作区', sessionIds: ['y1'], createdAt: '2026-01-03T00:00:00Z', updatedAt: '2026-01-04T00:00:00Z' } } }, defaultWorkspaceId: 'w2' }
writeFileSync(join(A.home, 'storages', 'workspace.json'), JSON.stringify(wsA, null, 2))
writeFileSync(join(B.home, 'storages', 'workspace.json'), JSON.stringify(wsB, null, 2))
await sleep(2500)

const r4 = await B.engine.syncPeer(peerA)
const merged = JSON.parse(readFileSync(join(B.home, 'storages', 'workspace.json'), 'utf8'))
check('工作区：workspaceIds 取并集', Array.isArray(merged.global.workspaceIds) && merged.global.workspaceIds.length === 2 && merged.global.workspaceIds.includes('w1') && merged.global.workspaceIds.includes('w2'), JSON.stringify(merged.global.workspaceIds))
check('工作区：两边工作区条目都在', Boolean(merged.tables.workspaces.w1) && Boolean(merged.tables.workspaces.w2), JSON.stringify(Object.keys(merged.tables.workspaces)))
check('工作区：归档名单只保留本机', JSON.stringify(merged.global.archivedSessionIds) === JSON.stringify(['s-b']), JSON.stringify(merged.global.archivedSessionIds))
check('工作区：置顶名单只保留本机', JSON.stringify(merged.global.pinnedSessionIds) === JSON.stringify(['p-b']), JSON.stringify(merged.global.pinnedSessionIds))
check('工作区：合并被记录', r4.merged >= 1, JSON.stringify({ merged: r4.merged, errors: r4.errors }))

await A.engine.stop()
await B.engine.stop()

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
process.exit(failed.length === 0 ? 0 : 1)
