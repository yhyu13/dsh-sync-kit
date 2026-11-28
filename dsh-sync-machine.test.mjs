// dsh-sync-machine.mjs 的单元闸：纯函数 + 临时目录 + 假面板，不碰真实 ~/.dsh。
// 用法：node --test dsh-sync-machine.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  compareVersions,
  copyPlugin,
  discoverPanel,
  listMachines,
  loadMachine,
  normalizeMachine,
  parseItemsFlag,
  parseListeningPorts,
  captureLive,
  parseSelection,
  planUpdate,
  portablePath,
  probePanel,
  saveMachine,
  shouldCopy,
  slugify,
} from './dsh-sync-machine.mjs'

const HERE = join(fileURLToPath(import.meta.url), '..')

function tempRoot() {
  return mkdtempSync(join(tmpdir(), 'dsh-machine-'))
}

test('slugify：显示名转成稳定的文件名，非法字符不会留下空名', () => {
  assert.equal(slugify('DESKTOP-QE51K9H'), 'desktop-qe51k9h')
  assert.equal(slugify('  My Laptop (#2) '), 'my-laptop-2')
  assert.equal(slugify('***'), 'machine')
  assert.equal(slugify('a'.repeat(80)).length, 48)
})

test('compareVersions：按数字段比较，不是字符串比较', () => {
  assert.equal(compareVersions('0.10.25', '0.10.9'), 1)
  assert.equal(compareVersions('0.10.25', '0.10.25'), 0)
  assert.equal(compareVersions('0.9.0', '0.10.0'), -1)
})

test('parseListeningPorts：Windows netstat 与 Linux ss 两种格式都能读，去重', () => {
  const win = [
    '  TCP    0.0.0.0:60698          0.0.0.0:0              LISTENING       56428',
    '  TCP    127.0.0.1:60685        0.0.0.0:0              LISTENING       56428',
    '  TCP    127.0.0.1:60685        127.0.0.1:52000        ESTABLISHED     56428',
    '  TCP    127.0.0.1:445          0.0.0.0:0              LISTENING       4',
  ].join('\r\n')
  assert.deepEqual(parseListeningPorts(win), [445, 60685, 60698])
  const linux = ['LISTEN 0 511 127.0.0.1:3080 0.0.0.0:*', 'LISTEN 0 128 0.0.0.0:22 0.0.0.0:*'].join('\n')
  assert.deepEqual(parseListeningPorts(linux), [22, 3080])
  assert.deepEqual(parseListeningPorts(''), [])
})

test('parseSelection：空=不改，all/none/列表/越界各有明确行为', () => {
  assert.equal(parseSelection('', 4), null)
  assert.deepEqual(parseSelection('all', 3), [0, 1, 2])
  assert.deepEqual(parseSelection('none', 3), [])
  assert.deepEqual(parseSelection('3,1,3', 4), [0, 2])
  assert.throws(() => parseSelection('9', 4), /编号越界/)
})

test('parseItemsFlag：setId=条目 的形式可重复累加并去重', () => {
  const map = parseItemsFlag(['sessions=proj/a,proj/b', 'profile=plugins/x', 'sessions=proj/a'])
  assert.deepEqual([...map.get('sessions')], ['proj/a', 'proj/b'])
  assert.deepEqual([...map.get('profile')], ['plugins/x'])
  assert.throws(() => parseItemsFlag(['sessions']), /setId=/)
})

test('planUpdate：新版本可写、同版本跳过、旧版本与其他机器领先都拦下', () => {
  assert.deepEqual(planUpdate({ localVersion: '0.10.26', vendoredVersion: '0.10.25' }).action, 'copy')
  assert.deepEqual(planUpdate({ localVersion: '0.10.25', vendoredVersion: '0.10.25' }).action, 'skip')
  assert.equal(planUpdate({ localVersion: '0.10.24', vendoredVersion: '0.10.25' }).action, 'block')
  const peerAhead = planUpdate({
    localVersion: '0.10.26',
    vendoredVersion: '0.10.25',
    machine: 'desktop-a',
    machines: [{ machine: 'desktop-b', pluginVersion: '0.10.27' }],
  })
  assert.equal(peerAhead.action, 'block')
  assert.match(peerAhead.reason, /desktop-b@0\.10\.27/)
  assert.equal(planUpdate({ localVersion: '0.10.26', vendoredVersion: '0.10.27', force: true }).action, 'copy')
})

test('机器档案：写读回一致，坏字段被拒，多台机器各存各的文件', () => {
  const root = tempRoot()
  const a = saveMachine({ machine: 'DESKTOP-A', label: 'Desktop A', deviceId: 'abc', profile: 'desktop', role: 'host', scope: { sets: ['sessions', 'profile'] } }, root)
  saveMachine({ machine: 'lap top', label: 'Lap Top', role: 'sub', scope: { sets: ['workspace'] } }, root)
  assert.equal(a.machine, 'desktop-a')
  assert.deepEqual(loadMachine('desktop-a', root).scope.sets, ['sessions', 'profile'])
  assert.equal(loadMachine('lap-top', root).role, 'sub')
  assert.deepEqual(listMachines(root).map((item) => item.machine), ['desktop-a', 'lap-top'])
  assert.equal(normalizeMachine(null), null)
  const bad = normalizeMachine({ machine: 'x', role: 'admin', scope: { sets: [1, 'profile', 'profile'], items: { sessions: 'nope' } } })
  assert.equal(bad.role, 'host')
  assert.deepEqual(bad.scope.sets, ['1', 'profile'])
  assert.deepEqual(bad.scope.items, {})
})

test('portablePath：家里目录压成 ~，已压缩的路径原样保留，家外路径只换斜杠', () => {
  const home = homedir()
  assert.equal(portablePath(join(home, '.dsh', 'x')), '~/.dsh/x')
  assert.equal(portablePath('~/.dsh/x'), '~/.dsh/x')
  assert.equal(portablePath('D:\\work\\p'), 'D:/work/p')
  assert.equal(portablePath(''), '')
})

test('captureLive：把面板的角色/实时/清理抄进档案，不改范围', () => {
  const machine = normalizeMachine({ machine: 'm1', role: 'host', scope: { sets: ['sessions'] } })
  const next = captureLive(machine, {
    settings: { role: 'sub', realtime: true, cleanup: { enabled: true, retentionDays: 30, backups: false, backupDays: 7, recycle: true, recycleMax: 50 } },
  })
  assert.equal(next.role, 'sub')
  assert.equal(next.live.role, 'sub')
  assert.equal(next.live.realtime, true)
  assert.equal(next.live.cleanup.retentionDays, 30)
  assert.equal(next.live.cleanup.backups, false)
  assert.deepEqual(next.scope.sets, ['sessions'])
  assert.equal(normalizeMachine({ machine: 'm2', live: { role: 'x', realtime: 1, cleanup: { retentionDays: 3 } } }).live.role, 'host')
})

test('copyPlugin：覆盖目标、跳过 node_modules 与 .git', () => {
  const root = tempRoot()
  const src = join(root, 'src')
  const dest = join(root, 'dest')
  mkdirSync(join(src, 'src'), { recursive: true })
  mkdirSync(join(src, 'node_modules', 'x'), { recursive: true })
  mkdirSync(join(src, '.git'), { recursive: true })
  writeFileSync(join(src, 'package.json'), '{"name":"p","version":"1.2.3"}\n')
  writeFileSync(join(src, 'src', 'index.js'), 'export {}\n')
  writeFileSync(join(src, 'node_modules', 'x', 'index.js'), 'x\n')
  mkdirSync(dest, { recursive: true })
  writeFileSync(join(dest, 'stale.js'), 'old\n')
  const count = copyPlugin(src, dest)
  assert.equal(count, 2)
  assert.equal(existsSync(join(dest, 'stale.js')), false)
  assert.equal(existsSync(join(dest, 'node_modules')), false)
  assert.equal(existsSync(join(dest, '.git')), false)
  assert.equal(shouldCopy(join('a', 'node_modules')), false)
  assert.equal(shouldCopy(join('a', 'index.js')), true)
})

test('面板探测：假 fetch 只在 4242 上返回 ok，其余 404', async () => {
  const called = []
  const fakeFetch = async (url) => {
    called.push(url)
    const port = Number(new URL(url).port)
    if (port !== 4242) return { ok: false, status: 404, json: async () => ({}) }
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, state: { port: 1234, sets: [], peers: [], device: { name: 'fake' }, settings: { role: 'host' } } }),
    }
  }
  const hit = await discoverPanel({ ports: [4000, 4242], fetchImpl: fakeFetch })
  assert.match(hit.url, /:4242\//)
  assert.equal(hit.state.settings.role, 'host')
  assert.equal(called.length, 2)
  assert.equal(await probePanel(4000, { fetchImpl: fakeFetch }), null)
  await assert.rejects(() => discoverPanel({ ports: [4000], fetchImpl: fakeFetch }), /没有端口响应/)
})

test('CLI 入口：help 退出 0 且列出全部命令，未知命令退出 2', () => {
  const cli = join(HERE, 'dsh-sync-machine.mjs')
  const help = execFileSync(process.execPath, [cli, 'help'], { encoding: 'utf8' })
  for (const command of ['list', 'status', 'init', 'scope', 'sync', 'update', 'pull']) {
    assert.ok(help.includes(command), `help 缺少 ${command}`)
  }
  try {
    execFileSync(process.execPath, [cli, 'nope'], { encoding: 'utf8', stdio: 'pipe' })
    assert.fail('未知命令应该非零退出')
  } catch (error) {
    assert.equal(error.status, 2)
  }
})

test('仓库里的机器档案都是合法 JSON 且文件名与 machine 字段一致', () => {
  const dir = join(HERE, 'machines')
  if (!existsSync(dir)) return
  for (const item of listMachines(HERE)) {
    assert.equal(item.machine + '.json', `${item.machine}.json`)
    const raw = JSON.parse(readFileSync(join(dir, `${item.machine}.json`), 'utf8'))
    assert.equal(raw.machine, item.machine)
    assert.ok(Array.isArray(raw.scope.sets))
  }
})
