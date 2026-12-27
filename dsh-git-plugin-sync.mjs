#!/usr/bin/env node
/**
 * dsh-git-plugin-sync.mjs
 * 
 * Pure Git-based plugin synchronization for DeepSeek Harness (DSH).
 * Zero external sync plugin dependencies. Zero daemons. Zero open ports.
 * 
 * Commands:
 *   export   Export local profile's installed plugins & configurations into Git repo
 *   apply    Apply plugins from Git repo to local DSH profile and run bundled pnpm install
 *   sync     Pull from Git repo (git pull --rebase) and apply to local profile
 *   status   Compare local profile plugins vs Git repo manifest
 * 
 * Options:
 *   --profile <name>       Profile to target (default: 'desktop', or 'all')
 *   --registry <url>       NPM registry for pnpm install (default: 'https://registry.npmjs.org/')
 *   --vendor-tarballs      On export, copy referenced local .tgz files into vendor/ for portability
 *   --commit               Auto git commit on export
 *   --push                 Auto git push on export
 *   --dry-run              Show planned changes without writing or installing
 *   --force                Proceed even if DeepSeek Harness is currently running
 */

import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = resolve(process.env.DSH_SYNC_KIT || HERE)
export const PROFILES_DIR = join(REPO_ROOT, 'profiles')
export const VENDOR_DIR = join(REPO_ROOT, 'vendor')

const DEFAULT_REGISTRY = 'https://registry.npmjs.org/'

// ---------------------------------------------------------------- Path Helpers

export function getDshHome() {
  const configured = String(process.env.DSH_HOME || '').trim()
  return configured ? resolve(configured) : join(homedir(), '.dsh')
}

export function findPnpmMjs() {
  const candidates = [
    join(process.env.LOCALAPPDATA || '', 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'),
    join(process.env.ProgramFiles || '', 'DeepSeek Harness', 'resources', 'runtime', 'primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'),
    '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs',
    '/usr/lib/deepseek-harness/resources/runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs',
  ]
  for (const c of candidates) {
    if (c && existsSync(c)) return c
  }
  return null
}

export function getProfileDir(profileName) {
  return join(getDshHome(), 'profiles', profileName)
}

/**
 * Expand portable paths (~/ or cross-machine user paths) to current machine's path.
 */
export function resolvePortablePath(rawPath, baseDir = process.cwd()) {
  let p = String(rawPath || '').trim()
  if (!p) return ''

  // If vendor-relative marker
  if (p.startsWith('vendor:')) {
    const filename = p.slice('vendor:'.length)
    const inVendor = join(VENDOR_DIR, filename)
    if (existsSync(inVendor)) return inVendor
  }

  // Handle ~/
  if (p === '~') return homedir()
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    p = join(homedir(), p.slice(2))
  } else {
    // Cross-user Windows home normalization: e.g. C:/Users/<other-user>/.dsh/... -> C:/Users/<current-user>/.dsh/...
    const userMatch = p.match(/^[A-Za-z]:[\\/]Users[\\/][^\\/]+[\\/](.*)$/i)
    if (userMatch) {
      const candidate = join(homedir(), userMatch[1])
      if (existsSync(candidate)) return candidate
    }
  }

  return isAbsolute(p) ? p : resolve(baseDir, p)
}

/**
 * Convert an absolute path to a portable path string.
 */
export function toPortablePath(absPath) {
  const val = String(absPath || '').replace(/\\/g, '/')
  const home = homedir().replace(/\\/g, '/')
  if (val.startsWith(home)) {
    return '~' + val.slice(home.length)
  }
  return val
}

function gitOutput(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
}

function samePath(a, b) {
  const left = resolve(a)
  const right = resolve(b)
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right
}

function remoteUrlToGitSpec(remoteUrl) {
  const url = String(remoteUrl || '').trim()
  if (!url) return null
  if (/^git\+/.test(url)) return url
  if (/^https?:\/\//.test(url)) return `git+${url}`
  if (/^ssh:\/\//.test(url)) return `git+${url}`
  const scp = url.match(/^git@([^:]+):(.+)$/)
  if (scp) return `git+ssh://git@${scp[1]}/${scp[2]}`
  return null
}

/**
 * For a link: dependency that is a clean git checkout with a pushed origin,
 * return a pinned git remote spec. Local uncommitted work or unpushed commits
 * deliberately stay as link: so another machine never silently gets a stale copy.
 */
export function toGitRemoteSpec(targetDir) {
  const target = resolve(targetDir)
  try {
    const top = gitOutput(target, ['rev-parse', '--show-toplevel'])
    if (!samePath(top, target)) return null
    if (gitOutput(target, ['status', '--porcelain', '--untracked-files=no'])) return null
    const remote = gitOutput(target, ['remote', 'get-url', 'origin'])
    const commit = gitOutput(target, ['rev-parse', 'HEAD'])
    if (!remote || !commit) return null
    if (!gitOutput(target, ['branch', '-r', '--contains', 'HEAD'])) return null
    const url = remoteUrlToGitSpec(remote)
    return url ? `${url}#${commit}` : null
  } catch {
    return null
  }
}

export function isDshRunning() {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('powershell', ['-NoProfile', '-Command', '(Get-Process | Where-Object { $_.ProcessName -match "DeepSeek Harness|dsh" } | Measure-Object).Count'], { encoding: 'utf8' })
      return Number(out.trim()) > 0
    } else {
      const out = execFileSync('pgrep', ['-f', 'DeepSeek Harness'], { encoding: 'utf8' })
      return out.trim().length > 0
    }
  } catch {
    return false
  }
}

// ---------------------------------------------------------------- YAML Block Parser

export function splitYamlBlocks(yamlText) {
  if (!yamlText) return []
  const parts = yamlText.split(/(?=^-[ \t]+(?:id:|insert:|name:))/gm)
  return parts.filter((p) => p && p.trim())
}

export function getBlockId(blockText) {
  const m = blockText.match(/^[ \t]*-[ \t]+id:[ \t]*["']?([^"'\r\n]+)["']?/m)
  return m ? m[1].trim() : null
}

// Absolute paths that only exist on one platform. A block carrying one is
// machine-specific config: merging it into another platform writes a path that
// can never resolve there (e.g. a Windows `C:\...python.exe` MCP command or a
// `C:/Users/.../SELF.md` self path), so the block is skipped instead.
const WINDOWS_ABS_PATH = /(?<![A-Za-z])[A-Za-z]:[\\/][^\s'"`]*/
// The lookbehind keeps URLs such as https://example.com/home/x out of the match.
const POSIX_ABS_PATH = /(?<![\w:/])\/(?:Applications|usr|opt|home|Library)\/[^\s'"`]*/

/**
 * Return 'windows' | 'posix' | null: which foreign platform's absolute path the
 * block contains, relative to `platform`.
 */
export function findForeignPath(blockText, platform = process.platform) {
  const text = String(blockText || '')
  if (platform !== 'win32' && WINDOWS_ABS_PATH.test(text)) return 'windows'
  if (platform === 'win32' && POSIX_ABS_PATH.test(text)) return 'posix'
  return null
}

export function mergeYamlPatches(localYaml, remoteYaml, { platform = process.platform } = {}) {
  const localBlocks = splitYamlBlocks(localYaml)
  const remoteBlocks = splitYamlBlocks(remoteYaml)

  const existingIds = new Set()
  for (const b of localBlocks) {
    const id = getBlockId(b)
    if (id) existingIds.add(id)
  }

  const added = []
  const skipped = []
  for (const rb of remoteBlocks) {
    const id = getBlockId(rb)
    // Don't import legacy dsh-sync plugin block
    if (id === 'dsh-sync') continue
    if (id && !existingIds.has(id)) {
      const foreign = findForeignPath(rb, platform)
      if (foreign) {
        skipped.push({ id, reason: foreign })
        existingIds.add(id)
        continue
      }
      added.push(rb.trimEnd())
      existingIds.add(id)
    }
  }

  if (added.length === 0) {
    return { merged: localYaml, addedCount: 0, skipped }
  }

  let merged = localYaml.trimEnd() + '\n\n' + added.join('\n\n') + '\n'
  return { merged, addedCount: added.length, skipped }
}

// ---------------------------------------------------------------- Core Actions

export function readLocalProfile(profileName) {
  const dir = getProfileDir(profileName)
  const pkgPath = join(dir, 'package.json')
  const patchPath = join(dir, 'cordis.patch.yml')

  if (!existsSync(pkgPath)) {
    return null
  }

  let pkg = {}
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  } catch (err) {
    throw new Error(`Failed to parse ${pkgPath}: ${err.message}`)
  }

  const rawDeps = pkg.dependencies || {}
  const rawBundles = pkg.dsh?.profile?.bundles || []

  // Filter out any legacy dsh-sync plugin
  const dependencies = {}
  for (const [k, v] of Object.entries(rawDeps)) {
    if (k !== 'dsh-plugin-dsh-sync') {
      dependencies[k] = v
    }
  }

  const bundles = rawBundles.filter((b) => b !== 'dsh-plugin-dsh-sync')
  const patchYaml = existsSync(patchPath) ? readFileSync(patchPath, 'utf8') : ''

  return {
    dir,
    pkgPath,
    patchPath,
    pkg,
    dependencies,
    bundles,
    patchYaml,
  }
}

export function exportProfile(profileName, { commit = false, push = false, vendorTarballs = false } = {}) {
  console.log(`\n=== Exporting profile [${profileName}] to Git ===`)
  const local = readLocalProfile(profileName)
  if (!local) {
    console.error(`Local profile [${profileName}] not found at ${getProfileDir(profileName)}`)
    return false
  }

  const targetDir = join(PROFILES_DIR, profileName)
  mkdirSync(targetDir, { recursive: true })

  const exportedDeps = { ...local.dependencies }

  // Vendor local .tgz tarballs if requested
  if (vendorTarballs) {
    mkdirSync(VENDOR_DIR, { recursive: true })
    for (const [dep, ver] of Object.entries(exportedDeps)) {
      if (/^(file:)/.test(ver) && ver.endsWith('.tgz')) {
        const rawPath = ver.replace(/^file:/, '')
        const resolved = resolvePortablePath(rawPath, local.dir)
        if (existsSync(resolved)) {
          const tarName = basename(resolved)
          const vendorDest = join(VENDOR_DIR, tarName)
          copyFileSync(resolved, vendorDest)
          console.log(`  [vendor] Copied ${tarName} -> vendor/`)
          exportedDeps[dep] = `vendor:${tarName}`
        }
      }
    }
  }

  // Clean local git checkouts become pinned git remote links; other link: deps stay machine-local.
  for (const [dep, ver] of Object.entries(exportedDeps)) {
    if (!ver.startsWith('link:')) continue
    const target = resolvePortablePath(ver.slice('link:'.length), local.dir)
    const gitSpec = toGitRemoteSpec(target)
    if (gitSpec) {
      exportedDeps[dep] = gitSpec
      console.log(`  [git] ${dep} -> ${gitSpec}`)
    } else {
      console.log(`  [link] ${dep}: kept as local link (not a clean pushed git checkout)`)
    }
  }

  const manifest = {
    version: 1,
    profile: profileName,
    updatedAt: new Date().toISOString(),
    updatedBy: hostname(),
    dependencies: exportedDeps,
    bundles: local.bundles,
  }

  const manifestPath = join(targetDir, 'plugins.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  console.log(`✓ Saved manifest: ${manifestPath}`)
  console.log(`  Dependencies: ${Object.keys(exportedDeps).join(', ') || '(none)'}`)
  console.log(`  Bundles:      ${local.bundles.join(', ')}`)

  if (local.patchYaml) {
    const patchPath = join(targetDir, 'cordis.patch.yml')
    writeFileSync(patchPath, local.patchYaml, 'utf8')
    console.log(`✓ Saved configuration patch: ${patchPath}`)
  }

  if (commit) {
    try {
      execFileSync('git', ['add', targetDir], { cwd: REPO_ROOT, stdio: 'inherit' })
      if (existsSync(VENDOR_DIR)) {
        execFileSync('git', ['add', VENDOR_DIR], { cwd: REPO_ROOT, stdio: 'inherit' })
      }
      const status = execFileSync('git', ['status', '--porcelain', targetDir], { cwd: REPO_ROOT, encoding: 'utf8' })
      if (status.trim()) {
        const msg = `feat(plugins): update plugin manifest for profile ${profileName} [${hostname()}]`
        execFileSync('git', ['commit', '-m', msg], { cwd: REPO_ROOT, stdio: 'inherit' })
        console.log(`✓ Committed: "${msg}"`)
      } else {
        console.log(`(No changes to commit for profile ${profileName})`)
      }
      if (push) {
        console.log(`Pushing to git remote...`)
        execFileSync('git', ['push'], { cwd: REPO_ROOT, stdio: 'inherit' })
        console.log(`✓ Pushed to remote`)
      }
    } catch (err) {
      console.error(`Git commit/push failed: ${err.message}`)
      return false
    }
  }

  return true
}

export function applyProfile(profileName, { dryRun = false, registry = DEFAULT_REGISTRY, force = false } = {}) {
  console.log(`\n=== Applying plugins for profile [${profileName}] ===`)

  if (!force && isDshRunning()) {
    console.warn(`\n[NOTICE] DeepSeek Harness is currently running.`)
    console.warn(`  DSH might overwrite package.json or cordis.patch.yml on shutdown.`)
    console.warn(`  It is recommended to close DSH before applying, or restart/reload DSH (Ctrl+R) after completion.`)
  }

  const manifestPath = join(PROFILES_DIR, profileName, 'plugins.json')
  const patchSourcePath = join(PROFILES_DIR, profileName, 'cordis.patch.yml')

  if (!existsSync(manifestPath)) {
    console.error(`No manifest found at ${manifestPath}. Run export on the source machine first.`)
    return false
  }

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const local = readLocalProfile(profileName)
  if (!local) {
    console.error(`Local profile [${profileName}] directory not found at ${getProfileDir(profileName)}`)
    return false
  }

  // 1. Compute Dependency Changes
  const newDeps = { ...(local.pkg.dependencies || {}) }
  delete newDeps['dsh-plugin-dsh-sync'] // Ensure LAN sync plugin is never added

  let depsChanged = false
  const unresolvableBundles = new Set()

  for (const [dep, rawVer] of Object.entries(manifest.dependencies || {})) {
    if (dep === 'dsh-plugin-dsh-sync') continue

    let ver = rawVer

    // Check if this is a vendor or local path dependency (vendor:, link:, file:, portal:)
    if (ver.startsWith('vendor:')) {
      const vendorFile = resolvePortablePath(ver)
      if (existsSync(vendorFile)) {
        ver = `file:${vendorFile.replace(/\\/g, '/')}`
      } else {
        console.log(`  [skip] ${dep}: vendor tarball not found (${ver})`)
        unresolvableBundles.add(dep)
        continue
      }
    } else if (/^(link|file|portal):/.test(ver)) {
      const rawTarget = ver.replace(/^(link|file|portal):/, '')
      const resolved = resolvePortablePath(rawTarget, local.dir)
      if (existsSync(resolved)) {
        ver = `${ver.split(':')[0]}:${resolved.replace(/\\/g, '/')}`
      } else {
        console.log(`  [skip] ${dep}: local path not found on this machine (${rawVer})`)
        unresolvableBundles.add(dep)
        continue
      }
    }

    if (newDeps[dep] !== ver) {
      console.log(`  [dep] + ${dep}@${ver} (was: ${newDeps[dep] || 'none'})`)
      newDeps[dep] = ver
      depsChanged = true
    }
  }

  // 2. Compute Bundle Changes
  const currentBundles = new Set(local.pkg.dsh?.profile?.bundles || [])
  currentBundles.delete('dsh-plugin-dsh-sync')

  let bundlesChanged = false
  for (const b of manifest.bundles || []) {
    if (b === 'dsh-plugin-dsh-sync') continue
    if (unresolvableBundles.has(b)) continue
    if (!currentBundles.has(b)) {
      console.log(`  [bundle] + ${b}`)
      currentBundles.add(b)
      bundlesChanged = true
    }
  }

  // 3. Compute Patch Changes
  let patchChanged = false
  let mergedPatch = local.patchYaml
  if (existsSync(patchSourcePath)) {
    const remotePatch = readFileSync(patchSourcePath, 'utf8')
    const { merged, addedCount, skipped = [] } = mergeYamlPatches(local.patchYaml, remotePatch)
    for (const s of skipped) {
      const what = s.reason === 'windows' ? 'Windows-only' : 'POSIX-only'
      console.log(`  [patch] ! skipped ${s.id}: contains a ${what} absolute path (not merged on ${process.platform})`)
    }
    if (addedCount > 0) {
      console.log(`  [patch] + Merged ${addedCount} configuration block(s) from remote cordis.patch.yml`)
      mergedPatch = merged
      patchChanged = true
    }
  }

  if (!depsChanged && !bundlesChanged && !patchChanged) {
    console.log(`✓ Profile [${profileName}] is already up-to-date with Git manifest. No changes needed.`)
    return true
  }

  if (dryRun) {
    console.log(`[dry-run] Planned modifications skipped.`)
    return true
  }

  // Write updated package.json
  local.pkg.dependencies = newDeps
  if (!local.pkg.dsh) local.pkg.dsh = {}
  if (!local.pkg.dsh.profile) local.pkg.dsh.profile = {}
  local.pkg.dsh.profile.bundles = Array.from(currentBundles)

  writeFileSync(local.pkgPath, JSON.stringify(local.pkg, null, 2) + '\n', 'utf8')
  console.log(`✓ Updated ${local.pkgPath}`)

  if (patchChanged) {
    writeFileSync(local.patchPath, mergedPatch, 'utf8')
    console.log(`✓ Updated ${local.patchPath}`)
  }

  // Run pnpm install
  const pnpmMjs = findPnpmMjs()
  if (!pnpmMjs) {
    console.warn(`[WARN] Could not find bundled pnpm.mjs. Please run 'pnpm install' manually in: ${local.dir}`)
    return true
  }

  console.log(`\nInstalling dependencies with bundled pnpm in ${local.dir} (registry: ${registry})...`)
  try {
    const pnpmArgs = ['install', `--registry=${registry}`, '--config.ignore-scripts=true']
    execFileSync(process.execPath, [pnpmMjs, ...pnpmArgs], {
      cwd: local.dir,
      stdio: 'inherit',
      env: { ...process.env },
    })
    console.log(`\n✓ All plugins installed successfully!`)
    console.log(`\n>>> Please restart DeepSeek Harness or reload the window (Ctrl+R) to activate newly installed plugins. <<<`)
    return true
  } catch (err) {
    console.error(`pnpm install failed: ${err.message}`)
    return false
  }
}

export function statusProfile(profileName) {
  console.log(`\n=== Status for profile [${profileName}] ===`)
  const local = readLocalProfile(profileName)
  if (!local) {
    console.log(`Local profile [${profileName}]: NOT FOUND at ${getProfileDir(profileName)}`)
    return
  }

  const manifestPath = join(PROFILES_DIR, profileName, 'plugins.json')
  const remoteManifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null

  console.log(`Local dependencies (${Object.keys(local.dependencies).length}):`)
  for (const [k, v] of Object.entries(local.dependencies)) {
    const remoteVer = remoteManifest?.dependencies?.[k]
    const match = remoteVer ? (remoteVer === v ? '(=)' : `(git has ${remoteVer})`) : '(local only)'
    console.log(`  - ${k}: ${v} ${match}`)
  }

  console.log(`Local bundles (${local.bundles.length}):`)
  for (const b of local.bundles) {
    const inGit = remoteManifest?.bundles?.includes(b) ? '(=)' : '(local only)'
    console.log(`  - ${b} ${inGit}`)
  }

  if (remoteManifest) {
    console.log(`\nGit manifest (updated ${remoteManifest.updatedAt} by ${remoteManifest.updatedBy}):`)
    const missingDeps = Object.keys(remoteManifest.dependencies || {}).filter((k) => !local.dependencies[k])
    const missingBundles = (remoteManifest.bundles || []).filter((b) => !local.bundles.includes(b))
    if (missingDeps.length > 0) {
      console.log(`  Pending dependencies to install: ${missingDeps.join(', ')}`)
    }
    if (missingBundles.length > 0) {
      console.log(`  Pending bundles to activate:      ${missingBundles.join(', ')}`)
    }
    if (missingDeps.length === 0 && missingBundles.length === 0) {
      console.log(`  ✓ All Git plugins are present locally!`)
    }
  } else {
    console.log(`\nGit manifest: No manifest committed yet for [${profileName}].`)
  }
}

// ---------------------------------------------------------------- CLI Entry

function printHelp() {
  console.log(`
dsh-git-plugin-sync — Pure Git-based plugin synchronization for DeepSeek Harness

Usage:
  node dsh-git-plugin-sync.mjs <command> [options]

Commands:
  export     Read local profile plugins & configurations, save to git repo manifest
  apply      Read git repo manifest, update local package.json, and run pnpm install
  sync       Run git pull --rebase, then apply manifest to local profile
  status     Show diff between local installed plugins and git manifest

Options:
  --profile <name>       Target profile: 'desktop' (default), 'web', or 'all'
  --registry <url>       NPM registry for pnpm install (default: 'https://registry.npmjs.org/')
  --vendor-tarballs      On export, copy referenced local .tgz files into vendor/ for portability
  Git dev links          Clean linked git checkouts export as git+<remote>#<commit>
  --commit               Auto git commit when exporting
  --push                 Auto git push when exporting
  --dry-run              Preview changes without writing or running pnpm install
  --force                Proceed even if DeepSeek Harness is currently running
  --help, -h             Show this help message
`)
}

export function main(argv = process.argv.slice(2)) {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) {
    printHelp()
    return 0
  }

  const command = argv[0]
  const args = argv.slice(1)

  const profileIdx = args.indexOf('--profile')
  const profileArg = profileIdx !== -1 ? args[profileIdx + 1] : 'desktop'

  const registryIdx = args.indexOf('--registry')
  const registry = registryIdx !== -1 ? args[registryIdx + 1] : DEFAULT_REGISTRY

  const commit = args.includes('--commit')
  const push = args.includes('--push')
  const dryRun = args.includes('--dry-run')
  const force = args.includes('--force')
  const vendorTarballs = args.includes('--vendor-tarballs')

  const profilesToProcess = profileArg === 'all' ? ['desktop', 'web'] : [profileArg]

  switch (command) {
    case 'export': {
      let ok = true
      for (const p of profilesToProcess) {
        if (!exportProfile(p, { commit, push, vendorTarballs })) ok = false
      }
      return ok ? 0 : 1
    }
    case 'apply': {
      let ok = true
      for (const p of profilesToProcess) {
        if (!applyProfile(p, { dryRun, registry, force })) ok = false
      }
      return ok ? 0 : 1
    }
    case 'sync': {
      console.log(`=== Pulling latest changes from Git ===`)
      try {
        execFileSync('git', ['pull', '--rebase'], { cwd: REPO_ROOT, stdio: 'inherit' })
      } catch (err) {
        console.error(`git pull failed: ${err.message}`)
        return 1
      }
      let ok = true
      for (const p of profilesToProcess) {
        if (!applyProfile(p, { dryRun, registry, force })) ok = false
      }
      return ok ? 0 : 1
    }
    case 'status': {
      for (const p of profilesToProcess) {
        statusProfile(p)
      }
      return 0
    }
    default:
      console.error(`Unknown command: ${command}`)
      printHelp()
      return 1
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const code = main()
  process.exit(code)
}
