// 产物验收闸：对交付的文本产物逐项输出 {id, status, detail, evidence}。
// 用法：
//   node dsh-sync-acceptance.mjs            正常验收
//   node dsh-sync-acceptance.mjs --self-test 证明这个闸会 fail（故意造一个缺失产物）
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const selfTest = process.argv.includes('--self-test')

const specs = [
  { id: 'A1', file: 'dsh-sync-peer-setup.md', kind: 'md', mustContain: ['## 2. 放行防火墙', '## 8. 本机双实例实测', '## 9. 远程 / VPN', '## 10. 每台机器一份设置', 'dsh-sync-verify-all.mjs', 'dsh-sync-machine.mjs', '39 项'] },
  { id: 'A2', file: 'dsh-sync-check.ps1', kind: 'ps1-bom', mustContain: ['New-NetFirewallRule', 'sync server listening on', 'deviceId'] },
  { id: 'A3', file: 'dsh-sync-e2e.mjs', kind: 'mjs', mustContain: ['process.exit', 'passed'] },
  { id: 'A4', file: 'dsh-sync-e2e2.mjs', kind: 'mjs', mustContain: ['process.exit', 'passed'] },
  { id: 'A5', file: 'dsh-sync-e2e3.mjs', kind: 'mjs', mustContain: ['process.exit', 'passed'] },
  { id: 'A6', file: 'dsh-sync-e2e4.mjs', kind: 'mjs', mustContain: ['process.exit', 'passed'] },
  { id: 'A7', file: 'dsh-sync-verify-all.mjs', kind: 'mjs', mustContain: ['合计', 'passed'] },
  { id: 'A8', file: 'plugin/package.json', kind: 'json', version: '0.10.25', mustContain: ['"name": "dsh-plugin-dsh-sync"'] },
  { id: 'A9', file: 'dsh-sync-machine.mjs', kind: 'mjs', mustContain: ['set-sets', 'machines', 'planUpdate', 'discoverPanel'] },
  { id: 'A10', file: 'dsh-sync-machine.test.mjs', kind: 'mjs', mustContain: ['node:test', 'planUpdate', 'discoverPanel', 'captureLive'] },
  { id: 'A11', file: 'machines/README.md', kind: 'md', mustContain: ['machines/<machine>.json', 'installedPlugins', 'role'] },
  { id: 'A12', file: 'machines/desktop-qe51k9h.json', kind: 'json', mustContain: ['"deviceId"', '"role"', '"installedPlugins"'] },
  { id: 'A13', file: 'dsh-sync-multimachine.test.mjs', kind: 'mjs', mustContain: ['origin.git', 'machine-b', '项通过', 'pluginVersion'] },
  { id: 'A14', file: 'dsh-git-plugin-sync.mjs', kind: 'mjs', mustContain: ['exportProfile', 'applyProfile', 'findPnpmMjs', 'resolvePortablePath', 'toGitRemoteSpec'] },
  { id: 'A15', file: 'dsh-git-plugin-sync.test.mjs', kind: 'mjs', mustContain: ['node:test', 'mergeYamlPatches', 'resolvePortablePath', 'toGitRemoteSpec'] },
  { id: 'A16', file: 'GIT-PLUGIN-SYNC-GUIDE.md', kind: 'md', mustContain: ['dsh-git-plugin-sync.mjs', 'export', 'apply'] },
]

// 自检模式：追加一个必然不存在的产物，验证闸会报 fail。
if (selfTest) {
  specs.push({ id: 'SELF', file: `nonexistent-${Date.now()}.md`, kind: 'md', mustContain: ['never'] })
}

const rows = []
let failures = 0

for (const spec of specs) {
  const abs = join(here, spec.file)
  if (!existsSync(abs)) {
    rows.push({ id: spec.id, status: 'fail', detail: '文件不存在', evidence: spec.file })
    failures++
    continue
  }
  const bytes = statSync(abs).size
  const raw = readFileSync(abs)
  const hasBom = raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf
  const text = raw.toString('utf8').replace(/^\uFEFF/, '')
  const lines = text.split(/\r?\n/).length
  const problems = []

  if (bytes === 0) problems.push('空文件')
  if (lines < 5) problems.push(`行数过少(${lines})`)

  // 编码口径：.ps1 必须是带 BOM 的 UTF-8（PowerShell 5.1 需要）；其余必须无 BOM。
  if (spec.kind === 'ps1-bom' && !hasBom) problems.push('缺少 BOM（PS 5.1 会按 GBK 解析中文）')
  if (spec.kind !== 'ps1-bom' && hasBom) problems.push('不应带 BOM')

  // 中文必须能正确解码，不出现典型 GBK 误读字。
  if (/\uFFFD/.test(text)) problems.push('存在替换字符（编码损坏）')

  for (const needle of spec.mustContain) {
    if (!text.includes(needle)) problems.push(`缺少关键内容: ${needle}`)
  }

  // json 类：清单里的版本号必须与 vendored 插件实际版本一致，防止副本漂移。
  if (spec.kind === 'json') {
    try {
      const parsed = JSON.parse(text)
      if (spec.version && parsed.version !== spec.version) {
        problems.push(`版本不符: 期望 ${spec.version}，实际 ${parsed.version}`)
      }
    } catch {
      problems.push('JSON 解析失败')
    }
  }

  const status = problems.length === 0 ? 'pass' : 'fail'
  if (status === 'fail') failures++
  rows.push({
    id: spec.id,
    status,
    detail: `${bytes} bytes / ${lines} lines / BOM=${hasBom}`,
    evidence: problems.length ? problems.join('; ') : spec.file,
  })
}

const idW = Math.max(...rows.map((r) => r.id.length))
for (const r of rows) {
  const mark = r.status === 'pass' ? 'PASS' : 'FAIL'
  console.log(`${r.id.padEnd(idW)}  ${mark}  ${r.detail}  ${r.status === 'pass' ? '' : '-> ' + r.evidence}`)
}

console.log('')
if (selfTest) {
  // 自检模式期望：SELF 项 fail，证明闸有效；其他项应全部 pass。
  const selfRow = rows.find((r) => r.id === 'SELF')
  const othersPass = rows.filter((r) => r.id !== 'SELF').every((r) => r.status === 'pass')
  const gateWorks = selfRow?.status === 'fail' && othersPass
  console.log(`自检：故意缺失的产物被判定 ${selfRow?.status}；其他产物 ${othersPass ? '全部 pass' : '有 fail'}`)
  console.log(gateWorks ? '结果：闸有效（会 fail）' : '结果：闸失效（没有正确报错）')
  process.exit(gateWorks ? 0 : 1)
}

console.log(failures === 0 ? `结果：${rows.length}/${rows.length} 项通过` : `结果：${failures} 项未通过`)
process.exit(failures === 0 ? 0 : 1)
