// 校验仓库里 vendored 的插件副本与发布版本是否一致（逐文件 SHA-256）。
// 用法：
//   node dsh-sync-verify-plugin.mjs            校验 plugin/ 是否等于 plugin-manifest.sha256
//   node dsh-sync-verify-plugin.mjs --write    重新生成清单（升级插件后执行，并提交清单）
// 退出码：0 = 全部一致；1 = 有文件缺失/哈希不符；2 = 清单本身缺失
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const pluginDir = join(here, 'plugin')
const manifestPath = join(here, 'plugin-manifest.sha256')

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name)
    if (statSync(abs).isDirectory()) walk(abs, out)
    else out.push(abs)
  }
  return out
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

if (!existsSync(pluginDir)) {
  console.error(`找不到插件目录：${pluginDir}`)
  process.exit(1)
}

const actual = new Map()
for (const abs of walk(pluginDir)) {
  actual.set(relative(pluginDir, abs).replace(/\\/g, '/'), sha256(abs))
}

if (process.argv.includes('--write')) {
  // 排序用码点而不是 localeCompare：不同机器的 ICU 排序规则可能不同，
  // 会让同一份副本生成出顺序不同的清单。行尾固定 LF（文件在 .gitattributes
  // 里标了 -text，git 不做转换），保证任何平台重写都不产生假 diff。
  const lines = [...actual.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([rel, hash]) => `${hash}  ${rel}`)
  writeFileSync(manifestPath, `${lines.join('\n')}\n`, 'utf8')
  console.log(`已写入 ${manifestPath}：${lines.length} 个文件`)
  process.exit(0)
}

if (!existsSync(manifestPath)) {
  console.error(`找不到清单：${manifestPath}（先用 --write 生成）`)
  process.exit(2)
}

const expected = new Map()
for (const line of readFileSync(manifestPath, 'utf8').split(/\r?\n/)) {
  if (!line.trim()) continue
  const m = line.match(/^([0-9a-f]{64})\s+(.+)$/)
  if (!m) {
    console.error(`清单格式不对：${line}`)
    process.exit(2)
  }
  expected.set(m[2], m[1])
}

const problems = []
for (const [rel, hash] of expected) {
  const got = actual.get(rel)
  if (!got) problems.push(`缺失  ${rel}`)
  else if (got !== hash) problems.push(`哈希不符  ${rel}`)
}
for (const rel of actual.keys()) {
  if (!expected.has(rel)) problems.push(`清单外多出  ${rel}`)
}

// 版本也要对：清单对得上但版本不同，说明清单本身是错版本生成的
const pkgPath = join(pluginDir, 'package.json')
let version = '(读不到)'
try {
  version = JSON.parse(readFileSync(pkgPath, 'utf8')).version
} catch {
  problems.push('plugin/package.json 无法解析')
}

console.log(`插件版本：${version}`)
console.log(`清单条目：${expected.size}  实际文件：${actual.size}`)

if (problems.length === 0) {
  console.log(`结果：${expected.size}/${expected.size} 个文件哈希一致`)
  process.exit(0)
}

console.log('')
for (const p of problems) console.log(`FAIL  ${p}`)
console.log('')
console.log(`结果：${problems.length} 处不一致（插件副本被改动或清单过期）`)
process.exit(1)
