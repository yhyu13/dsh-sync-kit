#!/usr/bin/env node
// 每台机器一份设置 + 选择同步范围 + 从本机安装回写仓库。
//
// 为什么需要它：
//   1. `plugin/` 是发布基准，但每台机器装的可能不是同一个版本；要能从「本机
//      实际安装的副本」更新仓库，并记录是哪台机器、哪个版本推上去的。
//   2. 同步范围（哪些集、哪些条目）本来就存在每台机器自己的
//      `~/.dsh/dsh-sync/sync-settings.json`，不进 git；这里把「这台机器选了
//      什么」明写成 `machines/<machine>.json`，多台机器各写各的文件，互不覆盖。
//   3. 选择要通过正在运行的插件面板生效（`set-sets`），而不是改完文件等重启。
//
// 用法（在仓库根目录）：
//   node dsh-sync-machine.mjs list
//   node dsh-sync-machine.mjs status
//   node dsh-sync-machine.mjs init [--name DESKTOP-X] [--profile desktop]
//   node dsh-sync-machine.mjs scope [--sets sessions,profile] [--items sessions=proj/a,proj/b]
//   node dsh-sync-machine.mjs sync [--peer <名字或 deviceId 前缀>] [--direction push|pull] [--yes]
//   node dsh-sync-machine.mjs update [--from <插件目录>] [--apply-version] [--commit] [--push]
//   node dsh-sync-machine.mjs pull
//
// 所有会改变外部状态的命令都先打印计划；`--yes` 只跳过确认，不跳过校验。
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import readline from 'node:readline/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const KIT_ROOT = resolve(process.env.DSH_SYNC_KIT || HERE)
export const MACHINES_DIR = join(KIT_ROOT, 'machines')
const PANEL_ROUTE = '/plugins/dsh-plugin-dsh-sync/panel'
const VENDORED_PLUGIN = join(KIT_ROOT, 'plugin')
const VERSION_RE = /^\d+\.\d+\.\d+/

// ---------------------------------------------------------------- 基础工具

export function slugify(text) {
  const slug = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
  return slug || 'machine'
}

export function nowIso() {
  return new Date().toISOString()
}

export function dshHome(env = process.env) {
  const configured = String(env.DSH_HOME || '').trim()
  return configured ? resolve(configured) : join(homedir(), '.dsh')
}

/** 把绝对路径压成 `~/...`，档案进 git 时不泄漏用户名。 */
export function portablePath(abs) {
  const value = String(abs || '')
  if (!value) return ''
  if (value === '~' || value.startsWith('~/') || value.startsWith('~\\')) return value.replace(/\\/g, '/')
  // Windows 盘符路径在 POSIX 上不是绝对路径：不认出来就会被当成相对当前目录压成
  // ~/...。只在「当前平台认为它不是绝对路径」时先短路；Windows 上盘符路径是绝对
  // 路径，必须继续走下面的家目录压缩（C:\Users\x\.dsh\y -> ~/.dsh/y）。
  if (/^[A-Za-z]:[\\/]/.test(value) && !isAbsolute(value)) return value.replace(/\\/g, '/')
  const home = homedir()
  const rel = relative(home, value)
  if (rel && !rel.startsWith('..') && !isAbsolute(rel)) return '~/' + rel.split(sep).join('/')
  return value.replace(/\\/g, '/')
}

/** 档案里存 `~/.dsh/...`（不泄漏用户名），读回来时展开成绝对路径。 */
export function expandHome(text) {
  const value = String(text || '')
  if (value === '~') return homedir()
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(homedir(), value.slice(2))
  return value
}

export function profileName(env = process.env) {
  return String(env.DSH_PROFILE || 'desktop').trim() || 'desktop'
}

export function installedPluginDir({ home = dshHome(), profile = profileName() } = {}) {
  return join(home, 'profiles', profile, 'node_modules', 'dsh-plugin-dsh-sync')
}

export function readJson(file, fallback = null) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8')
}

export function readPackageVersion(dir) {
  const pkg = readJson(join(dir, 'package.json'), null)
  return pkg && typeof pkg.version === 'string' ? pkg.version : null
}

export function compareVersions(a, b) {
  const pa = String(a || '').split('.').map((n) => Number.parseInt(n, 10) || 0)
  const pb = String(b || '').split('.').map((n) => Number.parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0
    const y = pb[i] || 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

// ---------------------------------------------------------------- 每台机器的档案

export function machineFilePath(slug, root = KIT_ROOT) {
  return join(root, 'machines', `${slug}.json`)
}

export function normalizeMachine(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const slug = slugify(value.machine || value.label || '')
  const scope = value.scope && typeof value.scope === 'object' && !Array.isArray(value.scope) ? value.scope : {}
  const sets = Array.isArray(scope.sets) ? [...new Set(scope.sets.map(String).filter(Boolean))] : []
  const items = {}
  if (scope.items && typeof scope.items === 'object' && !Array.isArray(scope.items)) {
    for (const [setId, list] of Object.entries(scope.items)) {
      if (Array.isArray(list)) items[String(setId)] = [...new Set(list.map(String).filter(Boolean))]
    }
  }
  return {
    version: 1,
    machine: slug,
    label: String(value.label || slug),
    deviceId: String(value.deviceId || ''),
    profile: String(value.profile || 'desktop'),
    pluginPath: portablePath(value.pluginPath),
    pluginVersion: String(value.pluginVersion || ''),
    role: value.role === 'sub' ? 'sub' : 'host',
    scope: { sets, items },
    live: normalizeLive(value.live),
    notes: String(value.notes || ''),
    updatedAt: String(value.updatedAt || nowIso()),
  }
}

/** 面板设置快照：只记录、不驱动行为；null 表示还没捕获过。 */
export function normalizeLive(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const cleanup = value.cleanup && typeof value.cleanup === 'object' && !Array.isArray(value.cleanup) ? value.cleanup : null
  const retentionDays = Number(cleanup?.retentionDays)
  return {
    role: value.role === 'sub' ? 'sub' : 'host',
    realtime: value.realtime === true,
    cleanup: cleanup
      ? {
          enabled: cleanup.enabled !== false,
          retentionDays: [0, 7, 30, 45, 90].includes(retentionDays) ? retentionDays : 7,
          backups: cleanup.backups !== false,
          backupDays: Number(cleanup.backupDays) || 45,
          recycle: cleanup.recycle !== false,
          recycleMax: Number(cleanup.recycleMax) || 100,
        }
      : null,
  }
}

/** 把正在运行的面板设置抄进档案（不改面板）。 */
export function captureLive(machine, state) {
  const settings = state && state.settings
  if (!settings) return normalizeMachine(machine)
  return normalizeMachine({
    ...machine,
    role: settings.role === 'sub' ? 'sub' : 'host',
    live: {
      role: settings.role,
      realtime: settings.realtime === true,
      cleanup: settings.cleanup || null,
    },
    updatedAt: nowIso(),
  })
}

export function loadMachine(slug, root = KIT_ROOT) {
  const raw = readJson(machineFilePath(slug, root), null)
  return normalizeMachine(raw)
}

export function listMachines(root = KIT_ROOT) {
  const dir = join(root, 'machines')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => loadMachine(name.slice(0, -5), root))
    .filter(Boolean)
    .sort((a, b) => a.machine.localeCompare(b.machine))
}

export function saveMachine(machine, root = KIT_ROOT) {
  const normalized = normalizeMachine(machine)
  writeJson(machineFilePath(normalized.machine, root), normalized)
  return normalized
}

/** 这台机器是谁：hostname + 插件自己的 device.json（没有就用 hostname）。 */
export function detectThisMachine({ home = dshHome(), profile = profileName(), env = process.env } = {}) {
  const device = readJson(join(home, 'dsh-sync', 'device.json'), null)
  const label = String(device?.name || hostname())
  return {
    machine: slugify(env.DSH_SYNC_MACHINE || label),
    label,
    deviceId: String(device?.deviceId || ''),
    profile,
    pluginPath: installedPluginDir({ home, profile }),
    pluginVersion: readPackageVersion(installedPluginDir({ home, profile })) || '',
  }
}

// ---------------------------------------------------------------- 面板发现与调用

/** 从 netstat / ss 输出里取本机监听端口（去重、只留 loopback 可试的）。 */
export function parseListeningPorts(text) {
  const ports = new Set()
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!/LISTEN(ING)?/i.test(line)) continue
    // Windows: TCP    127.0.0.1:60685   0.0.0.0:0   LISTENING  1234
    // Linux:   LISTEN 0 511 127.0.0.1:3080 0.0.0.0:*
    const matches = [...line.matchAll(/(?:^|\s)(?:127\.0\.0\.1|0\.0\.0\.0|\[::1?\]|\[::\]):(\d{2,5})(?=\s|$)/g)]
    for (const match of matches) {
      const port = Number.parseInt(match[1], 10)
      if (Number.isInteger(port) && port > 0 && port < 65536) ports.add(port)
    }
  }
  return [...ports].sort((a, b) => a - b)
}

function localListeningPorts() {
  try {
    const text = process.platform === 'win32'
      ? execFileSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8', timeout: 8000, windowsHide: true })
      : execFileSync('ss', ['-ltn'], { encoding: 'utf8', timeout: 8000 })
    return parseListeningPorts(text)
  } catch {
    return []
  }
}

export async function probePanel(port, { fetchImpl = fetch, timeoutMs = 700 } = {}) {
  const url = `http://127.0.0.1:${port}${PANEL_ROUTE}`
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'state' }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) return null
    const body = await response.json()
    return body?.ok === true && body.state ? { url, state: body.state } : null
  } catch {
    return null
  }
}

/** 找到正在跑插件面板的端口：显式 URL > 候选端口并发探测。 */
export async function discoverPanel({ panelUrl = process.env.DSH_SYNC_PANEL, ports = null, fetchImpl = fetch } = {}) {
  if (panelUrl) {
    const base = String(panelUrl).replace(/\/+$/, '')
    const url = base.endsWith(PANEL_ROUTE) ? base : base + PANEL_ROUTE
    // 面板的 `state` 动作返回 `{ ok, state }`（与 probePanel 一致）；其余动作是
    // `{ ok, ...字段 }` 摊平的。两种形状都接受，避免换插件版本后 status 报「无响应」。
    const body = await panelCall(url, 'state', {}, { fetchImpl }).catch(() => null)
    const state = body?.state || body || null
    if (!state) throw new Error(`DSH_SYNC_PANEL 指向的地址没有响应：${url}`)
    return { url, state }
  }
  const candidates = ports || localListeningPorts()
  if (!candidates.length) throw new Error('找不到本机监听端口；请用 --panel http://127.0.0.1:<端口> 指定 DSH 网页端口')
  const results = await Promise.all(candidates.map((port) => probePanel(port, { fetchImpl })))
  const hit = results.find(Boolean)
  if (!hit) {
    throw new Error('没有端口响应插件面板（DSH 可能没在运行）；可用 --panel http://127.0.0.1:<端口> 指定')
  }
  return hit
}

export async function panelCall(url, action, payload = {}, { fetchImpl = fetch, timeoutMs = 30000 } = {}) {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
    signal: AbortSignal.timeout(timeoutMs),
  })
  const body = await response.json().catch(() => null)
  if (!response.ok || !body?.ok) {
    const code = body?.error?.code || `http-${response.status}`
    const message = body?.error?.message || `面板返回 ${response.status}`
    throw Object.assign(new Error(`${code}: ${message}`), { code })
  }
  return body
}

// ---------------------------------------------------------------- 选择解析

/** "1,3" / "all" / "none" / "" -> 选中下标（0 基）；空串返回 null（表示不改）。 */
export function parseSelection(input, count) {
  const text = String(input || '').trim().toLowerCase()
  if (!text) return null
  if (text === 'all' || text === '*') return Array.from({ length: count }, (_, i) => i)
  if (text === 'none' || text === '0') return []
  const picked = new Set()
  for (const part of text.split(/[,\s]+/)) {
    if (!part) continue
    const n = Number.parseInt(part, 10)
    if (!Number.isInteger(n) || n < 1 || n > count) {
      throw new Error(`编号越界：${part}（可选 1-${count}）`)
    }
    picked.add(n - 1)
  }
  return [...picked].sort((a, b) => a - b)
}

/** `--items sessions=proj/a,proj/b --items profile=plugins/x` -> [{id, items}] */
export function parseItemsFlag(values) {
  const out = new Map()
  for (const raw of values || []) {
    const text = String(raw || '')
    const at = text.indexOf('=')
    if (at <= 0) throw new Error(`--items 需要 setId=条目1,条目2 的形式，收到：${text}`)
    const setId = text.slice(0, at).trim()
    const items = text.slice(at + 1).split(',').map((item) => item.trim()).filter(Boolean)
    if (!setId || !items.length) throw new Error(`--items 的集合或条目为空：${text}`)
    out.set(setId, [...new Set([...(out.get(setId) || []), ...items])])
  }
  return out
}

// ---------------------------------------------------------------- 更新计划

/**
 * 判断能不能把本机安装回写成仓库的 `plugin/`。
 * 阻止的条件都写清楚，避免一台旧机器把新版本覆盖回去。
 */
export function planUpdate({ localVersion, vendoredVersion, machines = [], machine = '', force = false } = {}) {
  if (!localVersion) return { action: 'block', reason: '读不到本机插件的版本（目录不存在或 package.json 坏了）' }
  if (!vendoredVersion) return { action: 'copy', reason: '仓库里还没有插件副本' }
  const ahead = machines
    .filter((item) => item.machine !== machine && item.pluginVersion && compareVersions(item.pluginVersion, localVersion) > 0)
    .map((item) => `${item.machine}@${item.pluginVersion}`)
  if (ahead.length && !force) {
    return { action: 'block', reason: `其他机器记录的版本更新：${ahead.join(', ')}；确认要回退请加 --force` }
  }
  const cmp = compareVersions(localVersion, vendoredVersion)
  if (cmp === 0) {
    return force
      ? { action: 'copy', reason: `版本相同（${localVersion}），按 --force 重写副本` }
      : { action: 'skip', reason: `已经是 ${vendoredVersion}，无需更新` }
  }
  if (cmp < 0) {
    if (!force) return { action: 'block', reason: `本机是 ${localVersion}，仓库已是 ${vendoredVersion}；旧版本不能覆盖新版本（要回退请加 --force）` }
    return { action: 'copy', reason: `按 --force 从 ${vendoredVersion} 回退到 ${localVersion}` }
  }
  return { action: 'copy', reason: `本机 ${localVersion} 比仓库 ${vendoredVersion} 新` }
}

export function shouldCopy(source) {
  const base = source.split(/[\\/]+/).pop() || ''
  return !['node_modules', '.git', '.cache', 'test', '.dsh-tmp'].includes(base)
}

/** 用本机安装覆盖仓库副本；返回复制后的文件数。 */
export function copyPlugin(src, dest) {
  if (!existsSync(join(src, 'package.json'))) throw new Error(`不是插件目录（缺 package.json）：${src}`)
  const tmp = `${dest}.next-${process.pid}`
  rmSync(tmp, { recursive: true, force: true })
  cpSync(src, tmp, { recursive: true, filter: (source) => shouldCopy(source) })
  rmSync(dest, { recursive: true, force: true })
  cpSync(tmp, dest, { recursive: true })
  rmSync(tmp, { recursive: true, force: true })
  return countFiles(dest)
}

export function countFiles(dir) {
  let total = 0
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name)
    total += statSync(abs).isDirectory() ? countFiles(abs) : 1
  }
  return total
}

// ---------------------------------------------------------------- 输出

function printTable(rows, headers) {
  const widths = headers.map((header, i) => Math.max(String(header).length, ...rows.map((row) => String(row[i]).length)))
  const line = (cells) => cells.map((cell, i) => String(cell).padEnd(widths[i])).join('  ').trimEnd()
  console.log(line(headers))
  console.log(widths.map((width) => '-'.repeat(width)).join('  '))
  for (const row of rows) console.log(line(row))
}

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  return rl.question(question).finally(() => rl.close())
}

function hasFlag(argv, name) {
  return argv.includes(`--${name}`)
}

function flagValue(argv, name, fallback = '') {
  const index = argv.indexOf(`--${name}`)
  if (index === -1) return fallback
  return argv[index + 1] || fallback
}

function flagValues(argv, name) {
  const out = []
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === `--${name}` && argv[i + 1]) out.push(argv[i + 1])
  }
  return out
}

// ---------------------------------------------------------------- 命令

async function cmdList() {
  const machines = listMachines()
  if (!machines.length) {
    console.log('还没有机器档案。先在本机执行：node dsh-sync-machine.mjs init')
    return 0
  }
  printTable(
    machines.map((item) => [item.machine, item.label, item.profile, item.pluginVersion || '-', item.role, item.scope.sets.join(',') || '-']),
    ['机器', '显示名', 'profile', '插件版本', '角色', '同步集'],
  )
  return 0
}

async function cmdStatus(argv) {
  const thisMachine = detectThisMachine()
  const vendored = readPackageVersion(VENDORED_PLUGIN)
  const profile = loadMachine(thisMachine.machine) || loadMachine(slugify(flagValue(argv, 'name', thisMachine.machine)))
  console.log(`本机：${thisMachine.label}`)
  console.log(`deviceId：${thisMachine.deviceId || '(未生成，DSH 未运行过)'}`)
  console.log(`profile：${thisMachine.profile}`)
  console.log(`本机插件：${thisMachine.pluginVersion || '(未安装)'}  ${thisMachine.pluginPath}`)
  console.log(`仓库副本：${vendored || '(没有)'}`)
  console.log(`机器档案：${profile ? `${profile.machine}.json（${profile.scope.sets.join(',') || '未选'}）` : '未建立'}`)
  let panel
  try {
    panel = await discoverPanel({ panelUrl: flagValue(argv, 'panel', '') || undefined })
  } catch (error) {
    console.log(`面板：未连上（${error.message}）`)
    return 0
  }
  const state = panel.state
  console.log(`面板：${panel.url}`)
  console.log(`设备：${state.device?.name}  角色：${state.settings?.role}  同步端口：${state.port}`)
  const enabled = state.sets.filter((set) => set.enabled).map((set) => set.id)
  console.log(`已选同步集：${enabled.join(',') || '(空)'}`)
  const live = normalizeLive(state.settings)
  if (profile?.live) {
    const archived = profile.live
    const same = JSON.stringify(archived) === JSON.stringify(live)
    console.log(`档案设置：角色=${archived.role} 实时=${archived.realtime ? '开' : '关'} 清理=${archived.cleanup ? `${archived.cleanup.retentionDays}天` : '-'}${same ? '（与面板一致）' : '（与面板不同，跑 scope --capture 或重新选择）'}`)
  } else {
    console.log('档案设置：尚未捕获（跑 scope --capture）')
  }
  console.log(`对端：${state.peers.length ? state.peers.map((peer) => `${peer.name}(${peer.role},${peer.online ? '在线' : '离线'})`).join('，') : '无'}`)
  return 0
}

async function cmdInit(argv) {
  const detected = detectThisMachine()
  const label = flagValue(argv, 'name', detected.label)
  let machine = normalizeMachine({
    ...detected,
    label,
    machine: slugify(flagValue(argv, 'machine', label)),
    profile: flagValue(argv, 'profile', detected.profile),
    role: flagValue(argv, 'role', 'host'),
    updatedAt: nowIso(),
  })
  const existing = loadMachine(machine.machine)
  if (existing && !hasFlag(argv, 'force')) {
    console.error(`已存在 machines/${machine.machine}.json；要覆盖请加 --force`)
    return 2
  }
  if (machine.pluginPath) machine.pluginVersion = readPackageVersion(expandHome(machine.pluginPath)) || machine.pluginVersion
  let captured = machine
  try {
    const panel = await discoverPanel({ panelUrl: flagValue(argv, 'panel', '') || undefined })
    captured = captureLive(machine, panel.state)
  } catch {
    // 面板没开也能建档；运行 scope --capture 再补设置快照。
  }
  saveMachine(captured)
  machine = captured
  console.log(`已写入 machines/${machine.machine}.json`)
  console.log(`  设备：${machine.label}  deviceId：${machine.deviceId || '(未生成)'}`)
  console.log(`  插件：${machine.pluginVersion || '(未安装)'}  ${machine.pluginPath}`)
  console.log('下一步：node dsh-sync-machine.mjs scope   # 选这台机器要同步什么')
  return 0
}

async function cmdScope(argv) {
  const slug = slugify(flagValue(argv, 'machine', detectThisMachine().machine))
  const machine = loadMachine(slug) || saveMachine({ ...detectThisMachine(), machine: slug })
  const panel = await discoverPanel({ panelUrl: flagValue(argv, 'panel', '') || undefined })
  const state = panel.state
  const sets = state.sets
  const capture = hasFlag(argv, 'capture')
  const explicit = flagValue(argv, 'sets', '')
  let chosen
  if (capture) {
    // 只把面板当前的开启状态记进档案，不改插件。用于「先在面板里调好，再落档」。
    chosen = sets.filter((set) => set.enabled).map((set) => set.id)
    console.log('捕获当前面板状态：' + (chosen.join(',') || '(空)'))
  } else if (explicit) {
    const wanted = new Set(explicit.split(',').map((id) => id.trim()).filter(Boolean))
    const unknown = [...wanted].filter((id) => !sets.some((set) => set.id === id))
    if (unknown.length) {
      console.error(`未知同步集：${unknown.join(', ')}；可选：${sets.map((set) => set.id).join(', ')}`)
      return 2
    }
    chosen = sets.filter((set) => wanted.has(set.id)).map((set) => set.id)
  } else if (process.stdin.isTTY) {
    console.log('当前同步集：')
    sets.forEach((set, index) => {
      const mark = set.enabled ? 'x' : ' '
      const scope = Array.isArray(set.items) && set.items.length ? ` 仅 ${set.items.length} 项` : ''
      console.log(`  [${mark}] ${index + 1}. ${set.id.padEnd(12)} ${set.label}${scope}`)
    })
    const defaultText = machine.scope.sets.length ? machine.scope.sets.join(',') : sets.filter((set) => set.enabled).map((set) => set.id).join(',')
    const answer = await ask(`输入要同步的编号（逗号分隔，all=全选，none=全不选，回车=保持 ${defaultText || '当前'}）：`)
    const selection = parseSelection(answer, sets.length)
    if (selection === null) {
      chosen = machine.scope.sets.length ? machine.scope.sets : sets.filter((set) => set.enabled).map((set) => set.id)
    } else {
      chosen = selection.map((index) => sets[index].id)
    }
  } else {
    console.error('非交互环境必须用 --sets 指定，例如 --sets sessions,profile')
    return 2
  }

  // 条目级范围：--items setId=a,b 或交互式挑选
  const itemMap = parseItemsFlag(flagValues(argv, 'items'))
  if (!capture && !itemMap.size && process.stdin.isTTY && !hasFlag(argv, 'no-items')) {
    const setId = (await ask('要按条目挑选某个集吗？输入集合 id（回车=全部条目同步）：')).trim()
    if (setId) {
      const listed = await panelCall(panel.url, 'list-items', { setId })
      const items = listed.items || []
      if (!items.length) console.log(`集合 ${setId} 没有可挑选的条目`)
      else {
        items.slice(0, 60).forEach((item, index) => console.log(`  ${index + 1}. ${item.id}`))
        if (items.length > 60) console.log(`  ……共 ${items.length} 项，只显示前 60 项`)
        const answer = await ask('输入要同步的条目编号（逗号分隔，回车=全部）：')
        const selection = parseSelection(answer, Math.min(items.length, 60))
        if (selection && selection.length) itemMap.set(setId, selection.map((index) => items[index].id))
      }
    }
  }

  if (capture) {
    const next = captureLive(machine, state)
    next.scope = { sets: chosen, items: machine.scope.items }
    next.updatedAt = nowIso()
    saveMachine(next)
    console.log(`已记录到 machines/${machine.machine}.json（未改插件）`)
    return 0
  }

  const entries = sets.map((set) => {
    const enabled = chosen.includes(set.id)
    if (!enabled) return { id: set.id, enabled: false }
    if (itemMap.has(set.id)) return { id: set.id, enabled: true, items: itemMap.get(set.id) }
    if (machine.scope.items[set.id]) return { id: set.id, enabled: true, items: machine.scope.items[set.id] }
    return { id: set.id, enabled: true, items: null }
  })

  console.log('将写入：' + chosen.join(',') + (itemMap.size ? `；条目范围：${[...itemMap].map(([id, list]) => `${id}=${list.length} 项`).join('，')}` : ''))
  if (!hasFlag(argv, 'yes')) {
    const answer = (await ask('确认应用到正在运行的插件？[y/N] ')).trim().toLowerCase()
    if (answer !== 'y' && answer !== 'yes') {
      console.log('已取消，没有改动。')
      return 1
    }
  }
  const result = await panelCall(panel.url, 'set-sets', { sets: entries })
  machine.scope = { sets: chosen, items: Object.fromEntries(itemMap) }
  machine.updatedAt = nowIso()
  saveMachine(machine)
  const now = result.state?.sets?.filter((set) => set.enabled).map((set) => set.id) || chosen
  console.log(`已应用：${now.join(',')}`)
  console.log(`已记录到 machines/${machine.machine}.json（下次回车默认就是这套）`)
  return 0
}

async function cmdSync(argv) {
  const panel = await discoverPanel({ panelUrl: flagValue(argv, 'panel', '') || undefined })
  const state = panel.state
  const peers = state.peers || []
  if (!peers.length) {
    console.error('没有发现/已配对的对端。先开两端面板并完成配对，或第 9 节的手动添加。')
    return 2
  }
  const wanted = flagValue(argv, 'peer', '')
  let peer
  if (wanted) {
    peer = peers.find((item) => item.deviceId.startsWith(wanted) || item.name === wanted || item.name.toLowerCase().includes(wanted.toLowerCase()))
    if (!peer) {
      console.error(`没有匹配的对端：${wanted}；可选：${peers.map((item) => item.name).join('，')}`)
      return 2
    }
  } else if (process.stdin.isTTY) {
    peers.forEach((item, index) => console.log(`  ${index + 1}. ${item.name}  ${item.online ? '在线' : '离线'}  ${item.trusted ? '已配对' : '未配对'}  角色=${item.role}`))
    const selection = parseSelection(await ask('选择对端编号：'), peers.length)
    if (!selection || selection.length !== 1) {
      console.error('需要且只能选一个对端')
      return 2
    }
    peer = peers[selection[0]]
  } else {
    console.error('非交互环境必须用 --peer 指定对端')
    return 2
  }

  let direction = flagValue(argv, 'direction', '')
  if (!direction) {
    direction = peer.role === 'host' ? 'pull' : 'push'
    if (process.stdin.isTTY) {
      const answer = (await ask(`方向：往对端推=push，从对端拉=pull；按它的角色建议 ${direction}，回车接受或输入 push/pull：`)).trim().toLowerCase()
      if (answer === 'push' || answer === 'pull') direction = answer
    }
  }
  if (direction !== 'push' && direction !== 'pull') {
    console.error('--direction 只能是 push 或 pull')
    return 2
  }

  const previewAction = direction === 'push' ? 'preview-push' : 'preview-pull'
  const preview = await panelCall(panel.url, previewAction, { deviceId: peer.deviceId })
  const files = preview.files || []
  console.log(`预演（${direction}，对端 ${peer.name}）：${preview.count ?? files.length} 个文件`)
  files.slice(0, 20).forEach((file) => console.log(`  ${file.set}:${file.rel}  ${file.size ?? ''}`))
  if (files.length > 20) console.log(`  ……共 ${files.length} 个文件`)

  if (!hasFlag(argv, 'yes')) {
    const answer = (await ask('执行？[y/N] ')).trim().toLowerCase()
    if (answer !== 'y' && answer !== 'yes') {
      console.log('已取消。')
      return 1
    }
  }
  const result = direction === 'push'
    ? await panelCall(panel.url, 'push', { deviceId: peer.deviceId })
    : await panelCall(panel.url, 'force-pull', { deviceId: peer.deviceId })
  const summary = result.result || {}
  console.log(`完成：${direction} ${peer.name}  ${summary.files ?? summary.count ?? ''} 个文件${summary.skipped ? `，跳过 ${summary.skipped}` : ''}`)
  return 0
}

function git(args, { allowFailure = false } = {}) {
  try {
    return execFileSync('git', ['-C', KIT_ROOT, ...args], { encoding: 'utf8', timeout: 60000, windowsHide: true }).trim()
  } catch (error) {
    if (allowFailure) return ''
    throw error
  }
}

async function cmdUpdate(argv) {
  const detected = detectThisMachine()
  const slug = slugify(flagValue(argv, 'machine', detected.machine))
  const existing = loadMachine(slug)
  const machine = existing || normalizeMachine({ ...detected, machine: slug })
  const from = resolve(expandHome(flagValue(argv, 'from', machine.pluginPath || detected.pluginPath)))
  const localVersion = readPackageVersion(from)
  const vendoredVersion = readPackageVersion(VENDORED_PLUGIN)
  const machines = listMachines()
  const plan = planUpdate({
    localVersion,
    vendoredVersion,
    machines,
    machine: slug,
    force: hasFlag(argv, 'force'),
  })
  console.log(`来源：${from}`)
  console.log(`本机：${localVersion || '(读不到)'}  仓库：${vendoredVersion || '(没有)'}`)
  console.log(`计划：${plan.action} —— ${plan.reason}`)
  if (plan.action === 'block') return 2
  if (plan.action === 'skip' && !hasFlag(argv, 'commit')) {
    console.log('副本已是最新，没有文件改动。')
    return 0
  }

  if (plan.action === 'copy') {
    if (!hasFlag(argv, 'yes')) {
      const answer = (await ask(`用 ${from} 覆盖 plugin/？[y/N] `)).trim().toLowerCase()
      if (answer !== 'y' && answer !== 'yes') {
        console.log('已取消。')
        return 1
      }
    }
    const files = copyPlugin(from, VENDORED_PLUGIN)
    console.log(`已复制 ${files} 个文件到 plugin/`)
  }
  execFileSync(process.execPath, [join(KIT_ROOT, 'dsh-sync-verify-plugin.mjs'), '--write'], { stdio: 'inherit', cwd: KIT_ROOT })
  const verifier = execFileSync(process.execPath, [join(KIT_ROOT, 'dsh-sync-verify-plugin.mjs')], { encoding: 'utf8', cwd: KIT_ROOT })
  console.log(verifier.trim())

  const nextPath = portablePath(from)
  const nextVersion = localVersion || machine.pluginVersion
  if (!existing || machine.pluginPath !== nextPath || machine.pluginVersion !== nextVersion) {
    machine.pluginPath = nextPath
    machine.pluginVersion = nextVersion
    machine.updatedAt = nowIso()
    saveMachine(machine)
  }

  let appliedVersion = false
  if (hasFlag(argv, 'apply-version') && vendoredVersion && localVersion && vendoredVersion !== localVersion) {
    appliedVersion = true
    for (const file of ['dsh-sync-acceptance.mjs', 'README.md', 'dsh-sync-peer-setup.md', 'NOTICE.md']) {
      const abs = join(KIT_ROOT, file)
      if (!existsSync(abs)) continue
      const text = readFileSync(abs, 'utf8')
      const next = text.split(vendoredVersion).join(localVersion)
      if (next !== text) {
        writeFileSync(abs, next, 'utf8')
        console.log(`已更新版本号：${file} ${vendoredVersion} -> ${localVersion}`)
      }
    }
  }

  const status = git(['status', '--short'])
  console.log('\ngit status:\n' + (status || '(干净)'))
  if (hasFlag(argv, 'commit')) {
    // 只提交本次 update 真正写过的文件：插件、清单、本机档案；只有改了版本号
    // 才带上文档。否则工作区里别人没提交的改动会被顺手卷进来。
    const paths = ['plugin', 'plugin-manifest.sha256', join('machines', `${slug}.json`)]
    if (appliedVersion) paths.push('dsh-sync-acceptance.mjs', 'README.md', 'dsh-sync-peer-setup.md', 'NOTICE.md')
    const existingPaths = paths.filter((path) => existsSync(join(KIT_ROOT, path)))
    git(['add', ...existingPaths])
    if (!git(['diff', '--cached', '--name-only'])) {
      console.log('没有可提交的改动（副本与清单都未变化）。')
      return 0
    }
    git(['commit', '-m', `chore(plugin): refresh vendored copy to ${localVersion} (${slug})`])
    console.log('已提交。')
    if (hasFlag(argv, 'push')) {
      git(['push', 'origin', 'HEAD'])
      console.log('已推送到 origin。')
    }
  } else if (status) {
    console.log('下一步：node dsh-sync-machine.mjs update --commit [--push]  或手动 review 后提交')
  }
  return 0
}

async function cmdPull() {
  console.log(git(['pull', '--ff-only']))
  execFileSync(process.execPath, [join(KIT_ROOT, 'dsh-sync-verify-plugin.mjs')], { stdio: 'inherit', cwd: KIT_ROOT })
  return 0
}

function usage() {
  console.log(`用法：node dsh-sync-machine.mjs <命令> [选项]

命令：
  list                      列出 machines/ 下每台机器的档案
  status                    本机身份、插件版本、机器档案、正在运行的面板状态
  init                      建立本机档案（--name 显示名 --profile desktop --role host --force）
  scope                     选择这台机器同步哪些集/条目（--sets a,b --items setId=a,b --capture --yes --no-items）
  sync                      选对端与方向并同步（--peer 名字/前缀 --direction push|pull --yes）
  update                    用本机安装更新仓库 plugin/（--from 目录 --force --apply-version --commit --push）
  pull                      git pull 后校验插件副本

通用：--panel http://127.0.0.1:<端口>  跳过端口自动探测
`)
}

export async function main(argv = process.argv.slice(2)) {
  const command = argv[0] || 'help'
  try {
    switch (command) {
      case 'list': return await cmdList()
      case 'status': return await cmdStatus(argv)
      case 'init': return await cmdInit(argv)
      case 'scope': return await cmdScope(argv)
      case 'sync': return await cmdSync(argv)
      case 'update': return await cmdUpdate(argv)
      case 'pull': return await cmdPull(argv)
      case 'help':
      case '--help':
      case '-h':
        usage()
        return 0
      default:
        console.error(`未知命令：${command}`)
        usage()
        return 2
    }
  } catch (error) {
    console.error(`失败：${error?.message || error}`)
    return 2
  }
}

// 用 realpath 比较：macOS 的 /var、/tmp 是符号链接，模块 URL 会被规范化成
// /private/var，argv[1] 却保持原样；直接 resolve 比较会把「直接运行」误判成
// 「被 import」，于是命令静默 exit 0、什么都不做。
const invokedDirectly = (() => {
  if (!process.argv[1]) return false
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
})()
if (invokedDirectly) {
  main().then((code) => process.exit(code))
}
