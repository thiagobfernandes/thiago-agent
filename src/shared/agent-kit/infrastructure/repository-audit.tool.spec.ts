import { mkdtemp, rm, symlink } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { repositoryAudit } from './repository-audit.tool.js'

it('reads only named clones and leaves main unchanged during a local audit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nous-audit-'))
  try {
    const cwd = join(root, 'api')
    const git = (...args: string[]) =>
      promisify(execFile)(
        'git',
        ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'user.name=Teste', '-c', 'user.email=test@example.org', ...args],
        { cwd },
      )
    await promisify(execFile)('git', ['init', '-b', 'main', cwd])
    await git('commit', '--allow-empty', '-m', 'versão local')
    await git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    const tool = repositoryAudit(root, ['api', 'link'], false)
    await symlink(cwd, join(root, 'link'))
    await expect(tool.handle({ repository: '../api' })).rejects.toThrow('escopo')
    await expect(tool.handle({ repository: 'link' })).rejects.toThrow('autorizado')
    expect(await tool.handle({ repository: 'api' })).toMatchObject({ latest: expect.stringContaining('Teste versão local'), commits: '', fetch: false })
    expect((await git('branch', '--show-current')).stdout.trim()).toBe('main')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
