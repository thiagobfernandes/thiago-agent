import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { GitWorktreeTaskWorkspaceAdapter } from './git-worktree.task-workspace.adapter.js'
import { TaskContextFilesystemAdapter } from './task-context.filesystem.adapter.js'

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' })
}

describe('TaskContextFilesystemAdapter', () => {
  let root: string
  let repository: string
  let otherProject: string
  let workspacePath: string

  beforeEach(async () => {
    root = realpathSync(mkdtempSync(path.join(tmpdir(), 'nous-context-')))
    repository = path.join(root, 'contexty')
    otherProject = path.join(root, 'portal')
    git(root, 'init', '-q', '-b', 'main', repository)
    git(repository, 'config', 'user.email', 'test@example.com')
    git(repository, 'config', 'user.name', 'Test')
    writeFileSync(path.join(repository, 'README.md'), '# Contexty\n')
    git(repository, 'add', '-A')
    git(repository, 'commit', '-q', '-m', 'init')
    mkdirSync(path.join(otherProject, 'assets'), { recursive: true })
    writeFileSync(path.join(otherProject, 'assets', 'logo.png'), 'png')
    writeFileSync(path.join(otherProject, 'assets', 'id_rsa'), 'secret')
    vi.stubEnv('AGENT_TASK_WORKTREES_PATH', path.join(root, 'worktrees'))
    workspacePath = (await new GitWorktreeTaskWorkspaceAdapter().prepare({ repositoryPath: repository, taskCode: 'CTX-015' }))!.path
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    rmSync(root, { recursive: true, force: true })
  })

  it('should copy a file created in the main repository after the worktree to the same relative path', async () => {
    mkdirSync(path.join(repository, 'marketing'))
    writeFileSync(path.join(repository, 'marketing', 'guia.md'), '# Guia\n')

    const imported = await new TaskContextFilesystemAdapter().importPaths({ workspacePath, paths: [path.join(repository, 'marketing')], allowedRoots: [] })

    expect(imported.refused).toEqual([])
    expect(readFileSync(path.join(workspacePath, 'marketing', 'guia.md'), 'utf8')).toBe('# Guia\n')
  })

  it('should copy from another allowed project into .nous-contexto and skip secrets inside a folder', async () => {
    const imported = await new TaskContextFilesystemAdapter().importPaths({
      workspacePath,
      paths: [path.join(otherProject, 'assets')],
      allowedRoots: [otherProject],
    })

    expect(imported.imported[0]?.target).toBe(path.join(workspacePath, '.nous-contexto', 'portal', 'assets'))
    expect(existsSync(path.join(workspacePath, '.nous-contexto', 'portal', 'assets', 'logo.png'))).toBe(true)
    expect(existsSync(path.join(workspacePath, '.nous-contexto', 'portal', 'assets', 'id_rsa'))).toBe(false)
  })

  it('should refuse paths outside the allowed folders, secrets and relative paths', async () => {
    writeFileSync(path.join(repository, '.env'), 'TOKEN=x\n')

    const imported = await new TaskContextFilesystemAdapter().importPaths({
      workspacePath,
      paths: [path.join(otherProject, 'assets', 'logo.png'), path.join(repository, '.env'), 'marketing/guia.md'],
      allowedRoots: [],
    })

    expect(imported.imported).toEqual([])
    expect(imported.refused.map((refusal) => refusal.reason)).toEqual([
      'fora das pastas liberadas para esta tarefa',
      'arquivo protegido',
      'caminho relativo: informe o caminho absoluto',
    ])
  })

  it('should copy only images inside the task folder to the WhatsApp delivery folder', async () => {
    mkdirSync(path.join(workspacePath, 'output'))
    writeFileSync(path.join(workspacePath, 'output', 'story-01.png'), 'png')
    writeFileSync(path.join(workspacePath, 'output', 'publicacao.md'), '# x')
    vi.spyOn(process, 'cwd').mockReturnValue(root)

    const exported = await new TaskContextFilesystemAdapter().exportDeliverables({
      workspacePath,
      paths: ['output/story-01.png', 'output/publicacao.md', '../../portal/assets/logo.png'],
      executionTaskId: 'task-1',
    })

    expect(exported).toEqual([path.join(root, 'storage/documents/generated/task-1/final/story-01.png')])
    expect(readFileSync(exported[0], 'utf8')).toBe('png')
  })
})
