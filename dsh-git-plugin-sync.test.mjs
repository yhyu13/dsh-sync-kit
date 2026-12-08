import test from 'node:test'
import assert from 'node:assert/strict'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  splitYamlBlocks,
  getBlockId,
  mergeYamlPatches,
  findForeignPath,
  resolvePortablePath,
  toPortablePath,
} from './dsh-git-plugin-sync.mjs'

test('splitYamlBlocks: splits multiple yaml array blocks correctly', () => {
  const yaml = `
# Header comments
- id: agent-default-model
  name: "@deepseek-ai/dsh-agent-default-model"
  config:
    model: deepseek-flash
- id: ui-settings
  config:
    enabled: false
`
  const blocks = splitYamlBlocks(yaml)
  assert.equal(blocks.length, 3) // header + 2 blocks
  assert.equal(getBlockId(blocks[1]), 'agent-default-model')
  assert.equal(getBlockId(blocks[2]), 'ui-settings')
})

test('mergeYamlPatches: adds new blocks and does not duplicate existing blocks', () => {
  const local = `
- id: agent-default-model
  config:
    model: my-custom-model
`
  const remote = `
- id: agent-default-model
  config:
    model: remote-model
- id: new-plugin-config
  config:
    foo: bar
- id: dsh-sync
  config:
    discovery: true
`
  const { merged, addedCount } = mergeYamlPatches(local, remote)
  assert.equal(addedCount, 1) // only 'new-plugin-config' added; 'dsh-sync' filtered out; 'agent-default-model' preserved
  assert.match(merged, /model: my-custom-model/)
  assert.match(merged, /- id: new-plugin-config/)
  assert.doesNotMatch(merged, /dsh-sync/)
})

test('mergeYamlPatches: returns 0 added when all blocks already exist', () => {
  const local = `
- id: foo
  config: 1
`
  const remote = `
- id: foo
  config: 2
`
  const { addedCount } = mergeYamlPatches(local, remote)
  assert.equal(addedCount, 0)
})

test('resolvePortablePath: handles ~/ paths properly', () => {
  const res = resolvePortablePath('~/.dsh/profiles')
  assert.equal(res, join(homedir(), '.dsh', 'profiles'))
})

test('toPortablePath: compresses home directory to ~/', () => {
  const abs = join(homedir(), '.dsh', 'plugins')
  const portable = toPortablePath(abs)
  assert.equal(portable, '~/.dsh/plugins')
})

// ---------------------------------------------------------------- platform guard

test('findForeignPath: detects Windows-only absolute paths off Windows', () => {
  const block = `
- id: mcp-manager
  config:
    servers:
      windows-mcp:
        command: 'C:\\Users\\someone\\.venv\\Scripts\\python.exe'
`
  assert.equal(findForeignPath(block, 'darwin'), 'windows')
  assert.equal(findForeignPath(block, 'win32'), null)
})

test('findForeignPath: does not mistake URLs for Windows drive paths', () => {
  const block = `
- id: dsh-world
  config:
    outlets:
      - url: http://127.0.0.1:8931/reply
      - url: https://registry.npmjs.org/
`
  assert.equal(findForeignPath(block, 'darwin'), null)
})

test('findForeignPath: detects POSIX-only paths on Windows', () => {
  const block = `
- id: local-tool
  config:
    command: '/Applications/DeepSeek Harness.app/Contents/MacOS/x'
`
  assert.equal(findForeignPath(block, 'win32'), 'posix')
  assert.equal(findForeignPath(block, 'darwin'), null)
})

test('mergeYamlPatches: skips Windows-only block on macOS and reports it', () => {
  const local = `
- id: keep-me
  config:
    a: 1
`
  const remote = `
- id: mcp-manager
  config:
    command: 'C:/Users/someone/.venv/Scripts/python.exe'
- id: portable-block
  config:
    a: 2
`
  const { merged, addedCount, skipped } = mergeYamlPatches(local, remote, { platform: 'darwin' })
  assert.equal(addedCount, 1)
  assert.deepEqual(skipped, [{ id: 'mcp-manager', reason: 'windows' }])
  assert.match(merged, /- id: portable-block/)
  assert.doesNotMatch(merged, /mcp-manager/)
})

test('mergeYamlPatches: keeps the same block on Windows', () => {
  const local = `
- id: keep-me
  config:
    a: 1
`
  const remote = `
- id: mcp-manager
  config:
    command: 'C:/Users/someone/.venv/Scripts/python.exe'
`
  const { addedCount, skipped } = mergeYamlPatches(local, remote, { platform: 'win32' })
  assert.equal(addedCount, 1)
  assert.deepEqual(skipped, [])
})

test('mergeYamlPatches: a skipped id is not re-added by a later duplicate', () => {
  const remote = `
- id: dup
  config:
    p: 'C:/x/y'
- id: dup
  config:
    p: 'portable'
`
  const { addedCount, skipped } = mergeYamlPatches('', remote, { platform: 'linux' })
  assert.equal(addedCount, 0)
  assert.equal(skipped.length, 1)
})
