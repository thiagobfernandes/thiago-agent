import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { NodeModulesMachineWorkspaceAdapter } from './node-modules.machine-workspace.adapter.js'

it('removes only the link to the shared dependencies and keeps a real folder', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'nous-machine-'))
  try {
    const shared = path.join(root, 'main', 'node_modules')
    const worktree = path.join(root, 'worktree')
    mkdirSync(shared, { recursive: true })
    mkdirSync(worktree)
    writeFileSync(path.join(shared, 'keep.txt'), 'x')
    symlinkSync(shared, path.join(worktree, 'node_modules'))

    const adapter = new NodeModulesMachineWorkspaceAdapter()
    await adapter.detachSharedDependencies(worktree)
    await adapter.detachSharedDependencies(path.join(root, 'main'))

    expect(existsSync(path.join(worktree, 'node_modules'))).toBe(false)
    expect(existsSync(path.join(shared, 'keep.txt'))).toBe(true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
