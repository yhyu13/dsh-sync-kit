// 两台机器共用同一个 git 远端的完整演练，跑真实 git 与真实 CLI，不碰真实 ~/.dsh。
//
// 验证的四条：
//   1. A 用本机较新插件更新仓库并提交推送，B 拉下来就能拿到 0.10.26 且产物闸全过。
//   2. B 的本机副本较旧时，update 拒绝覆盖仓库。
//   3. B 升级到 0.10.27 后能更新并推送，A 拉下来拿到 0.10.27。
//   4. 两台机器的档案同时存在，各自记录自己推过的版本；A 不能反向覆盖更新的版本。
//
// 用法：node --test dsh-sync-multimachine.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const KIT = dirname(fileURLToPath(import.meta.url))

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true })
}

function initRepo(dir) {
  mkdirSync(dir, { recursive: true })
  cpSync(KIT, dir, {
    recursive: true,
    filter: (src) => !/[\\/]\.git([\\/]|$)/.test(src) && !/[\\/]node_modules([\\/]|$)/.test(src) && !src.includes('.dsh-tmp'),
  })
  git(dir, ['init', '-b', 'main'])
  git(dir, ['config', 'user.email', 'test@example.com'])
  git(dir, ['config', 'user.name', 'machine-test'])
  git(dir, ['add', '-A'])
  git(dir, ['commit', '-m', 'seed'])
}

function fakeHome(dir, machineName, version) {
  const profile = join(dir, 'profiles', 'desktop', 'node_modules', 'dsh-plugin-dsh-sync')
  cpSync(join(KIT, 'plugin'), profile, { recursive: true })
  const pkgPath = join(profile, 'package.json')
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  pkg.version = version
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8')
  mkdirSync(join(dir, 'dsh-sync'), { recursive: true })
  writeFileSync(join(dir, 'dsh-sync', 'device.json'), JSON.stringify({ version: 1, deviceId: 'id-' + machineName, name: machineName }), 'utf8')
  return { home: dir, plugin: profile }
}

function runCli(repo, home, machine, args) {
  const result = spawnSync(process.execPath, [join(repo, 'dsh-sync-machine.mjs'), ...args], {
    cwd: repo,
    encoding: 'utf8',
    windowsHide: true,
    env: {
      ...process.env,
      DSH_SYNC_KIT: repo,
      DSH_HOME: home,
      DSH_PROFILE: 'desktop',
      DSH_SYNC_MACHINE: machine,
    },
  })
  return { code: result.status, out: `${result.stdout || ''}${result.stderr || ''}` }
}

function versionOf(dir) {
  return JSON.parse(readFileSync(join(dir, 'plugin', 'package.json'), 'utf8')).version
}

test('两台机器通过同一个 git 远端更新插件：旧副本被拦、新副本可推、档案各记各的', { timeout: 180000 }, () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-multi-'))
  const origin = join(root, 'origin.git')
  git(root, ['init', '--bare', '-b', 'main', origin])

  const seed = join(root, 'seed')
  initRepo(seed)
  git(seed, ['remote', 'add', 'origin', origin])
  git(seed, ['push', '-u', 'origin', 'main'])

  const repoA = join(root, 'machine-a')
  const repoB = join(root, 'machine-b')
  git(root, ['clone', origin, repoA])
  git(root, ['clone', origin, repoB])
  for (const repo of [repoA, repoB]) {
    git(repo, ['config', 'user.email', 'test@example.com'])
    git(repo, ['config', 'user.name', 'machine-test'])
  }

  const homeA = fakeHome(join(root, 'home-a'), 'MACHINE-A', '0.10.26')
  const homeB = fakeHome(join(root, 'home-b'), 'MACHINE-B', '0.10.25')

  // 1) A 先更新并推送。
  const aUpdate = runCli(repoA, homeA.home, 'machine-a', ['update', '--from', homeA.plugin, '--apply-version', '--yes', '--commit', '--push'])
  assert.equal(aUpdate.code, 0, aUpdate.out)
  assert.equal(versionOf(repoA), '0.10.26')
  assert.match(git(repoA, ['log', '--oneline', '-1']), /0\.10\.26/)

  // 2) B 拉下来得到新版本；B 的本机仍是 0.10.25，必须被拦。
  git(repoB, ['pull', '--ff-only', 'origin', 'main'])
  assert.equal(versionOf(repoB), '0.10.26')
  const acceptanceB = spawnSync(process.execPath, [join(repoB, 'dsh-sync-acceptance.mjs')], { cwd: repoB, encoding: 'utf8' })
  assert.equal(acceptanceB.status, 0, acceptanceB.stdout + acceptanceB.stderr)
  assert.match(acceptanceB.stdout, /结果：\d+\/\d+ 项通过/)

  const bBlocked = runCli(repoB, homeB.home, 'machine-b', ['update'])
  assert.equal(bBlocked.code, 2, bBlocked.out)
  assert.match(bBlocked.out, /block|本机是 0\.10\.25/)
  assert.equal(versionOf(repoB), '0.10.26')

  // 3) B 升级到 0.10.27 后可以更新并推送。
  const homeB2 = fakeHome(join(root, 'home-b2'), 'MACHINE-B', '0.10.27')
  const bUpdate = runCli(repoB, homeB2.home, 'machine-b', ['update', '--from', homeB2.plugin, '--apply-version', '--yes', '--commit', '--push'])
  assert.equal(bUpdate.code, 0, bUpdate.out)
  assert.equal(versionOf(repoB), '0.10.27')

  // 4) A 拉下来拿到 0.10.27；两台档案都在，A 的档案仍记 0.10.26。
  git(repoA, ['pull', '--ff-only', 'origin', 'main'])
  assert.equal(versionOf(repoA), '0.10.27')
  const archiveA = JSON.parse(readFileSync(join(repoA, 'machines', 'machine-a.json'), 'utf8'))
  const archiveB = JSON.parse(readFileSync(join(repoA, 'machines', 'machine-b.json'), 'utf8'))
  assert.equal(archiveA.pluginVersion, '0.10.26')
  assert.equal(archiveB.pluginVersion, '0.10.27')
  assert.ok(existsSync(join(repoA, 'machines', 'desktop-qe51k9h.json')), '原有机器档案不应被删')

  // 5) A 的本机还是 0.10.26，不能反向覆盖 0.10.27。
  const aBlocked = runCli(repoA, homeA.home, 'machine-a', ['update'])
  assert.equal(aBlocked.code, 2, aBlocked.out)
  assert.equal(versionOf(repoA), '0.10.27')
})
