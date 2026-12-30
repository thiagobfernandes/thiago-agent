import { execFile } from 'node:child_process'
import { access, appendFile, mkdir, readFile, realpath, symlink } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { Injectable, Logger } from '@nestjs/common'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { TaskWorkspacePort } from '../../domain/ports/task-workspace.port.js'
import { DeliverTaskWorkspacePropsType, PrepareTaskWorkspacePropsType, TaskDeliveryType, TaskWorkspaceType } from '../../domain/types/task-workspace.type.js'
import { OrchestrationEnvironmentSchema } from '../orchestration-environment.schema.js'

const runFile = promisify(execFile)
const GIT_TIMEOUT_MS = 60_000
const BRANCH_PREFIX = 'nous/'
const SHARED_DEPENDENCY_DIRECTORY = 'node_modules'
const COMMIT_AUTHOR_TRAILER = 'Co-Authored-By: NOUS <nous@localhost>'

// Cada tarefa de projeto roda num worktree próprio a partir do ramo padrão atualizado, nunca na pasta em uso (no NOUS, a
// pasta que está rodando). Retomada reaproveita o mesmo worktree, pelo código da tarefa.
@Injectable()
export class GitWorktreeTaskWorkspaceAdapter extends TaskWorkspacePort {
  private readonly logger = new Logger(GitWorktreeTaskWorkspaceAdapter.name)
  private readonly environment = createEnvironment(OrchestrationEnvironmentSchema)
  private readonly worktreesRoot = path.resolve(process.cwd(), this.environment.AGENT_TASK_WORKTREES_PATH)

  async prepare({ repositoryPath, taskCode }: PrepareTaskWorkspacePropsType): Promise<TaskWorkspaceType | undefined> {
    if (!this.environment.AGENT_TASK_WORKTREES_ENABLED) return undefined
    const repositoryRoot = await this.findRepositoryRoot(repositoryPath)
    if (!repositoryRoot) return undefined
    const branch = buildBranchName(taskCode)
    const worktreePath = path.join(this.worktreesRoot, path.basename(repositoryRoot), taskCode.toLowerCase())
    const base = await this.findBaseRef(repositoryRoot)
    if (!(await exists(worktreePath))) await this.addWorktree(repositoryRoot, worktreePath, branch, base)
    await this.shareDependencies(repositoryRoot, worktreePath)
    return { path: worktreePath, branch, base, repositoryPath: repositoryRoot }
  }

  async deliver(taskWorkspace: TaskWorkspaceType, { taskCode, title }: DeliverTaskWorkspacePropsType): Promise<TaskDeliveryType> {
    await git(taskWorkspace.path, ['add', '-A'])
    const selfRepository = await isSameDirectory(taskWorkspace.repositoryPath, process.cwd())
    const hasStagedChanges = await this.hasStagedChanges(taskWorkspace.path)
    if (hasStagedChanges) await git(taskWorkspace.path, ['commit', '-q', '-m', buildCommitMessage(taskCode, title)])
    // O Hermes pode ter commitado durante a tarefa: a entrega existe mesmo sem nada novo para gravar agora.
    if (!hasStagedChanges && !(await this.hasOwnCommits(taskWorkspace))) return { branch: taskWorkspace.branch, committed: false, selfRepository }
    const commitSha = (await git(taskWorkspace.path, ['rev-parse', '--short', 'HEAD'])).trim()
    return { branch: taskWorkspace.branch, committed: true, commitSha, selfRepository }
  }

  private async findRepositoryRoot(repositoryPath: string): Promise<string | undefined> {
    try {
      return (await git(repositoryPath, ['rev-parse', '--show-toplevel'])).trim()
    } catch {
      return undefined
    }
  }

  // Sem rede ou sem origin, a tarefa parte do HEAD local: buscar atualização é melhor esforço, não condição.
  private async findBaseRef(repositoryRoot: string): Promise<string> {
    await git(repositoryRoot, ['fetch', '-q', 'origin']).catch((error: unknown) =>
      this.logger.warn({ event: LogEventEnum.TASK_WORKSPACE_FETCH_FAILED, message: 'git fetch failed, using local base', error }),
    )
    const originHead = await git(repositoryRoot, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).catch(() => '')
    return originHead.trim() || 'HEAD'
  }

  private async addWorktree(repositoryRoot: string, worktreePath: string, branch: string, base: string): Promise<void> {
    await mkdir(path.dirname(worktreePath), { recursive: true })
    await git(repositoryRoot, ['worktree', 'add', '-q', '-B', branch, worktreePath, base])
    this.logger.log({ event: LogEventEnum.TASK_WORKSPACE_PREPARED, message: 'task worktree created', branch })
  }

  // Dependências não são versionadas: o worktree usa as do repositório principal por link, para build e testes rodarem.
  private async shareDependencies(repositoryRoot: string, worktreePath: string): Promise<void> {
    const source = path.join(repositoryRoot, SHARED_DEPENDENCY_DIRECTORY)
    const target = path.join(worktreePath, SHARED_DEPENDENCY_DIRECTORY)
    if (!(await exists(source)) || (await exists(target))) return
    await this.excludeFromCommits(worktreePath, SHARED_DEPENDENCY_DIRECTORY)
    await symlink(source, target, 'dir')
  }

  // O link é arquivo para o git: ".gitignore" com "node_modules/" não o pega. O exclude local (não versionado) garante que
  // ele nunca entra no commit da tarefa.
  private async excludeFromCommits(worktreePath: string, entry: string): Promise<void> {
    const excludePath = path.resolve(worktreePath, (await git(worktreePath, ['rev-parse', '--git-path', 'info/exclude'])).trim())
    const current = await readFile(excludePath, 'utf8').catch(() => '')
    if (current.split('\n').includes('/' + entry)) return
    await mkdir(path.dirname(excludePath), { recursive: true })
    await appendFile(excludePath, (current && !current.endsWith('\n') ? '\n' : '') + '/' + entry + '\n')
  }

  private async hasOwnCommits({ path: worktreePath, base }: TaskWorkspaceType): Promise<boolean> {
    if (base === 'HEAD') return false
    return Number((await git(worktreePath, ['rev-list', '--count', `${base}..HEAD`])).trim()) > 0
  }

  private async hasStagedChanges(worktreePath: string): Promise<boolean> {
    try {
      await git(worktreePath, ['diff', '--cached', '--quiet'])
      return false
    } catch {
      return true
    }
  }
}

export function buildBranchName(taskCode: string): string {
  return BRANCH_PREFIX + taskCode.toLowerCase().replace(/[^a-z0-9-]/g, '-')
}

export function buildCommitMessage(taskCode: string, title: string): string {
  const subject = `feat(${taskCode}): ${title.replace(/\s+/g, ' ').trim()}`.slice(0, 100)
  return `${subject}\n\n${COMMIT_AUTHOR_TRAILER}`
}

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await runFile('git', args, { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 })
  return stdout
}

async function isSameDirectory(firstPath: string, secondPath: string): Promise<boolean> {
  const [firstRealPath, secondRealPath] = await Promise.all([realpath(firstPath).catch(() => firstPath), realpath(secondPath).catch(() => secondPath)])
  return firstRealPath === secondRealPath
}

async function exists(candidatePath: string): Promise<boolean> {
  try {
    await access(candidatePath)
    return true
  } catch {
    return false
  }
}
