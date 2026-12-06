import test from 'node:test'
import assert from 'node:assert/strict'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  splitYamlBlocks,
  getBlockId,
  mergeYamlPatches,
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
