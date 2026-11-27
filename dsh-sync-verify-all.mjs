// 一条命令跑完全部双实例测试。用法：node dsh-sync-verify-all.mjs
// 每个测试文件都在临时目录里自建隔离实例，不接触真实数据。
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

// 四套测试都直接加载插件源码。先装插件再跑，否则会连报四行模块找不到。
// DSH_SYNC_PKG 指包根目录或它的 src 目录都可以；不设则按 profile 的 node_modules 位置解析。
const pkgRoot =
  process.env.DSH_SYNC_PKG ||
  join(homedir(), '.dsh', 'profiles', process.env.DSH_PROFILE || 'desktop', 'node_modules', 'dsh-plugin-dsh-sync')
const pkgDir = existsSync(join(pkgRoot, 'src')) ? join(pkgRoot, 'src') : pkgRoot
if (!existsSync(join(pkgDir, 'engine.js'))) {
  console.error(`找不到插件源码：${join(pkgDir, 'engine.js')}`)
  console.error('先按 dsh-sync-peer-setup.md 第 1 节装好插件，再重启 DSH 跑这条命令。')
  console.error('用克隆里的副本时：$env:DSH_SYNC_PKG="<克隆目录>\\plugin"; node .\\dsh-sync-verify-all.mjs')
  process.exit(2)
}

const suites = [
  ['基线链路（传输/删除/未配对）', 'dsh-sync-e2e.mjs'],
  ['会话与工作区（追加/分叉/并集）', 'dsh-sync-e2e2.mjs'],
  ['凭据与模型块（API_KEY/白名单块）', 'dsh-sync-e2e3.mjs'],
  ['真实发现与配对（面板链路）', 'dsh-sync-e2e4.mjs'],
]

console.log(`插件源码：${pkgDir}`)
console.log('')

let totalPassed = 0
let totalAll = 0
let failedSuites = 0
const rows = []

for (const [label, file] of suites) {
  const abs = join(here, file)
  if (!existsSync(abs)) {
    rows.push([label, file, '缺失', '-'])
    failedSuites++
    continue
  }
  const run = spawnSync(process.execPath, [abs], { encoding: 'utf8', timeout: 120000 })
  const out = `${run.stdout || ''}${run.stderr || ''}`
  const match = out.match(/(\d+)\/(\d+) passed/)
  const passed = match ? Number(match[1]) : 0
  const all = match ? Number(match[2]) : 0
  totalPassed += passed
  totalAll += all
  if (run.status !== 0) failedSuites++
  rows.push([label, file, match ? `${passed}/${all}` : '未产出结果', run.status === 0 ? 'OK' : 'FAIL'])

  if (run.status !== 0) {
    console.log(`\n--- ${file} 输出 ---`)
    console.log(out.trim())
    console.log('--- 输出结束 ---\n')
  }
}

const width = Math.max(...rows.map((r) => r[0].length))
console.log('')
for (const [label, file, score, state] of rows) {
  console.log(`${state.padEnd(5)} ${label.padEnd(width)}  ${score.padStart(7)}  (${file})`)
}
console.log('')
if (failedSuites > 0) {
  console.log(`合计 ${totalPassed}/${totalAll} passed，${failedSuites} 个测试文件失败 —— 结果不完整，不要当成通过`)
} else {
  console.log(`合计 ${totalPassed}/${totalAll} passed，全部通过`)
}
process.exit(failedSuites === 0 ? 0 : 1)
