import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { buildBranchName, buildCommitMessage, GitWorktreeTaskWorkspaceAdapter } from './git-worktree.task-workspace.adapter.js'

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' })
}

describe('GitWorktreeTaskWorkspaceAdapter', () => {
  let root: string
  let repository: string

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'nous-worktree-'))
    repository = path.join(root, 'orbita')
    mkdirSync(path.join(repository, 'node_modules'), { recursive: true })
    git(root, 'init', '-q', '-b', 'main', repository)
    git(repository, 'config', 'user.email', 'test@example.com')
    git(repository, 'config', 'user.name', 'Test')
    writeFileSync(path.join(repository, '.gitignore'), 'node_modules/\n')
    writeFileSync(path.join(repository, 'README.md'), '# Orbita\n')
    git(repository, 'add', '-A')
    git(repository, 'commit', '-q', '-m', 'init')
    vi.stubEnv('AGENT_WORKSPACE_PATH', root)
    vi.stubEnv('AGENT_TASK_WORKTREES_PATH', path.join(root, 'worktrees'))
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(root, { recursive: true, force: true })
  })

  it('should create a worktree per task from the repository, sharing node_modules, and reuse it on resume', async () => {
    const adapter = new GitWorktreeTaskWorkspaceAdapter()

    const taskWorkspace = await adapter.prepare({ repositoryPath: repository, taskCode: 'ORB-010' })
    const resumed = await adapter.prepare({ repositoryPath: repository, taskCode: 'ORB-010' })

    expect(taskWorkspace).toMatchObject({ path: path.join(root, 'worktrees', 'orbita', 'orb-010'), branch: 'nous/orb-010', base: 'HEAD' })
    expect(resumed?.path).toBe(taskWorkspace?.path)
    expect(existsSync(path.join(taskWorkspace!.path, 'README.md'))).toBe(true)
    expect(lstatSync(path.join(taskWorkspace!.path, 'node_modules')).isSymbolicLink()).toBe(true)
    expect(git(repository, 'status', '--porcelain')).toBe('')
  })

  it('should commit the task changes on the task branch and leave the main checkout untouched', async () => {
    const adapter = new GitWorktreeTaskWorkspaceAdapter()
    const taskWorkspace = (await adapter.prepare({ repositoryPath: repository, taskCode: 'ORB-011' }))!
    writeFileSync(path.join(taskWorkspace.path, 'feature.ts'), 'export const feature = 1\n')

    const taskDelivery = await adapter.deliver(taskWorkspace, { taskCode: 'ORB-011', title: 'Filtro de distância' })
    const nothingNew = await adapter.deliver(taskWorkspace, { taskCode: 'ORB-011', title: 'Filtro de distância' })

    expect(taskDelivery).toMatchObject({ branch: 'nous/orb-011', committed: true })
    expect(nothingNew.committed).toBe(false)
    expect(git(repository, 'log', '-1', '--format=%s', 'nous/orb-011').trim()).toBe('feat(ORB-011): Filtro de distância')
    expect(git(repository, 'show', '--stat', '--format=', 'nous/orb-011')).not.toContain('node_modules')
    expect(existsSync(path.join(repository, 'feature.ts'))).toBe(false)
  })

  it('should report the delivery when Hermes already committed everything during the task', async () => {
    const adapter = new GitWorktreeTaskWorkspaceAdapter()
    const prepared = (await adapter.prepare({ repositoryPath: repository, taskCode: 'ORB-012' }))!
    const taskWorkspace = { ...prepared, base: 'main' }
    const delivery = { taskCode: 'ORB-012', title: 'Filtro' }
    expect((await adapter.deliver(taskWorkspace, delivery)).committed).toBe(false)
    writeFileSync(path.join(taskWorkspace.path, 'feature.ts'), 'export const feature = 1\n')
    git(taskWorkspace.path, 'add', '-A')
    git(taskWorkspace.path, 'commit', '-q', '-m', 'feat: parcial')

    expect(await adapter.deliver(taskWorkspace, delivery)).toMatchObject({ committed: true, commitSha: expect.any(String) })
  })

  it('should not use a worktree outside a git repository', async () => {
    const plainDirectory = path.join(root, 'plain')
    mkdirSync(plainDirectory)

    expect(await new GitWorktreeTaskWorkspaceAdapter().prepare({ repositoryPath: plainDirectory, taskCode: 'ORB-012' })).toBeUndefined()
  })

  it('should build a safe branch name and a short commit subject', () => {
    expect(buildBranchName('NOUS-040')).toBe('nous/nous-040')
    expect(buildCommitMessage('NOUS-040', 'Título\n com   espaços')).toMatch(/^feat\(NOUS-040\): Título com espaços\n\nCo-Authored-By: NOUS/)
  })

  it('should copy the owner untracked context into the task worktree without committing it when the task leaves it untouched', async () => {
    mkdirSync(path.join(repository, 'marketing'), { recursive: true })
    writeFileSync(path.join(repository, 'marketing', 'README.md'), '# Guia\n')
    writeFileSync(path.join(repository, 'marketing', 'notas.md'), 'rascunho\n')
    writeFileSync(path.join(repository, '.env'), 'TOKEN=x\n')
    const adapter = new GitWorktreeTaskWorkspaceAdapter()

    const taskWorkspace = (await adapter.prepare({ repositoryPath: repository, taskCode: 'ORB-020' }))!
    writeFileSync(path.join(taskWorkspace.path, 'marketing', 'notas.md'), 'rascunho revisado\n')
    writeFileSync(path.join(taskWorkspace.path, 'feature.ts'), 'export const feature = 1\n')
    await adapter.deliver(taskWorkspace, { taskCode: 'ORB-020', title: 'Peça' })

    expect(readFileSync(path.join(taskWorkspace.path, 'marketing', 'README.md'), 'utf8')).toBe('# Guia\n')
    expect(existsSync(path.join(taskWorkspace.path, '.env'))).toBe(false)
    const committedFiles = git(repository, 'show', '--name-only', '--format=', 'nous/orb-020')
    expect(committedFiles).toContain('feature.ts')
    expect(committedFiles).toContain('marketing/notas.md')
    expect(committedFiles).not.toContain('marketing/README.md')
  })
})
