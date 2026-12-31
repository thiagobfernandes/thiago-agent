import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { GitWorktreeDevWorkspaceAdapter } from './git-worktree.dev-workspace.adapter.js'

describe('GitWorktreeDevWorkspaceAdapter', () => {
  let root: string
  let repository: string
  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' })

  beforeEach(() => {
    root = realpathSync(mkdtempSync(path.join(tmpdir(), 'dev-workspace-')))
    repository = path.join(root, 'app')
    mkdirSync(path.join(repository, 'api/node_modules'), { recursive: true })
    mkdirSync(path.join(repository, 'node_modules'))
    writeFileSync(path.join(repository, '.gitignore'), 'node_modules/\n')
    writeFileSync(path.join(repository, 'api/a.ts'), 'a')
    git(repository, 'init', '-q')
    git(repository, 'add', '-A')
    git(repository, 'commit', '-q', '-m', 'x')
    vi.stubEnv('AGENT_TASK_WORKTREES_PATH', path.join(root, 'worktrees'))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(root, { recursive: true, force: true })
  })

  it('should give the session its own branch, share dependencies and keep them out of commits', async () => {
    writeFileSync(path.join(repository, 'novo.ts'), 'x')
    const workspace = await new GitWorktreeDevWorkspaceAdapter().prepare(repository, 'abc12345')

    expect(workspace).toEqual({ path: path.join(root, 'worktrees/app/dev-abc12345'), branch: 'dev/abc12345', uncommittedFiles: 1 })
    expect(git(workspace.path, 'branch', '--show-current').trim()).toBe('dev/abc12345')
    expect(existsSync(path.join(workspace.path, 'node_modules'))).toBe(true)
    expect(git(workspace.path, 'status', '--porcelain')).toBe('')
    expect(git(repository, 'status', '--porcelain').trim()).toBe('?? novo.ts')
  })

  it('should open in the same subfolder when the project is part of a repository', async () => {
    const workspace = await new GitWorktreeDevWorkspaceAdapter().prepare(path.join(repository, 'api'), 'abc12345')

    expect(workspace.path).toBe(path.join(root, 'worktrees/app/dev-abc12345/api'))
    expect(existsSync(path.join(workspace.path, 'a.ts'))).toBe(true)
    expect(existsSync(path.join(workspace.path, 'node_modules'))).toBe(true)
    expect(git(workspace.path, 'status', '--porcelain')).toBe('')
  })

  it('should use the folder itself when it is not a git repository', async () => {
    const folder = path.join(root, 'solta')
    mkdirSync(folder)
    expect(await new GitWorktreeDevWorkspaceAdapter().prepare(folder, 'abc12345')).toEqual({ path: folder, uncommittedFiles: 0 })
  })
})
