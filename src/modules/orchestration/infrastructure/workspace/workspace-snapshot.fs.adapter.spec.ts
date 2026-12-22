import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { WorkspaceSnapshotFsAdapter } from './workspace-snapshot.fs.adapter.js'

describe('WorkspaceSnapshotFsAdapter', () => {
  let sandbox: string
  let workspace: string

  beforeEach(async () => {
    sandbox = await mkdtemp(path.join(tmpdir(), 'workspace-snapshot-'))
    workspace = path.join(sandbox, 'workspace')
    await mkdir(path.join(workspace, 'src'), { recursive: true })
    await writeFile(path.join(workspace, 'src/a.ts'), 'export const a = 1\n')
    await writeFile(path.join(workspace, '.env'), 'TOKEN=x\n')
    await writeFile(path.join(sandbox, 'outside.ts'), 'fora\n')
    await symlink(path.join(sandbox, 'outside.ts'), path.join(workspace, 'src/escape.ts'))
  })
  afterEach(() => rm(sandbox, { recursive: true, force: true }))

  it('should hash files inside the workspace and change when the content changes', async () => {
    const adapter = new WorkspaceSnapshotFsAdapter()
    const before = await adapter.fingerprint(workspace, ['src/a.ts'])
    await writeFile(path.join(workspace, 'src/a.ts'), 'export const a = 2\n')
    const after = await adapter.fingerprint(workspace, ['src/a.ts'])
    expect(before['src/a.ts']).toMatch(/^[0-9a-f]{64}$/)
    expect(after['src/a.ts']).not.toBe(before['src/a.ts'])
  })

  it('should leave out missing, escaping, absolute and protected paths', async () => {
    const fingerprints = await new WorkspaceSnapshotFsAdapter().fingerprint(workspace, [
      'src/missing.ts',
      '../outside.ts',
      'src/escape.ts',
      path.join(sandbox, 'outside.ts'),
      '.env',
    ])
    expect(fingerprints).toEqual({})
  })
})
