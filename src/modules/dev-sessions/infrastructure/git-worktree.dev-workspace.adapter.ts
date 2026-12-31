import { execFile } from 'node:child_process'
import { access, appendFile, mkdir, readFile, realpath, symlink } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { Injectable } from '@nestjs/common'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { DevWorkspacePort } from '../domain/ports/dev-workspace.port.js'
import type { DevWorkspaceType } from '../domain/types/dev-workspace.type.js'
import { DevSessionsEnvironmentSchema } from './dev-sessions-environment.schema.js'

const runFile = promisify(execFile)
const GIT_TIMEOUT_MS = 60_000
const DEPENDENCY_DIRECTORY = 'node_modules'

// Cada sessão tem worktree e ramo próprios a partir do que está commitado na pasta principal: a pasta em uso (no NOUS, a que
// está no ar) nunca é editada.
@Injectable()
export class GitWorktreeDevWorkspaceAdapter extends DevWorkspacePort {
  private readonly worktreesRoot = path.resolve(process.cwd(), createEnvironment(DevSessionsEnvironmentSchema).AGENT_TASK_WORKTREES_PATH)

  async exists(directory: string): Promise<boolean> {
    return exists(directory)
  }

  async prepare(repositoryPath: string, sessionCode: string): Promise<DevWorkspaceType> {
    const repositoryRoot = await this.findRepositoryRoot(repositoryPath)
    if (!repositoryRoot) return { path: repositoryPath, uncommittedFiles: 0 }
    const branch = `dev/${sessionCode}`
    const worktreePath = path.join(this.worktreesRoot, path.basename(repositoryRoot), `dev-${sessionCode}`)
    await mkdir(path.dirname(worktreePath), { recursive: true })
    await git(repositoryRoot, ['worktree', 'add', '-q', '-b', branch, worktreePath, 'HEAD'])
    // Projeto que é subpasta do repositório: a sessão abre na mesma subpasta da worktree.
    const projectDirectory = path.relative(repositoryRoot, await realpath(repositoryPath))
    for (const directory of new Set(['', projectDirectory])) await this.shareDependencies(repositoryRoot, worktreePath, directory)
    return { path: path.join(worktreePath, projectDirectory), branch, uncommittedFiles: await this.countUncommittedFiles(repositoryRoot) }
  }

  async countUncommittedFiles(directory: string): Promise<number> {
    const status = await git(directory, ['status', '--porcelain']).catch(() => '')
    return status.split('\n').filter(Boolean).length
  }

  private async findRepositoryRoot(repositoryPath: string): Promise<string | undefined> {
    try {
      const repositoryRoot = (await git(repositoryPath, ['rev-parse', '--show-toplevel'])).trim()
      // Repositório sem nenhum commit não tem de onde criar worktree.
      await git(repositoryRoot, ['rev-parse', '--verify', '-q', 'HEAD'])
      return repositoryRoot
    } catch {
      return undefined
    }
  }

  private async shareDependencies(repositoryRoot: string, worktreePath: string, directory: string): Promise<void> {
    const source = path.join(repositoryRoot, directory, DEPENDENCY_DIRECTORY)
    const target = path.join(worktreePath, directory, DEPENDENCY_DIRECTORY)
    if (!(await exists(source)) || (await exists(target)) || !(await exists(path.dirname(target)))) return
    await this.excludeFromCommits(worktreePath, '/' + path.posix.join(directory, DEPENDENCY_DIRECTORY))
    await symlink(source, target, 'dir')
  }

  // O link é arquivo para o git: ".gitignore" com "node_modules/" não o pega.
  private async excludeFromCommits(worktreePath: string, entry: string): Promise<void> {
    const excludePath = path.resolve(worktreePath, (await git(worktreePath, ['rev-parse', '--git-path', 'info/exclude'])).trim())
    const current = await readFile(excludePath, 'utf8').catch(() => '')
    if (current.split('\n').includes(entry)) return
    await mkdir(path.dirname(excludePath), { recursive: true })
    await appendFile(excludePath, (current && !current.endsWith('\n') ? '\n' : '') + entry + '\n')
  }
}

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await runFile('git', args, { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 })
  return stdout
}

async function exists(candidatePath: string): Promise<boolean> {
  try {
    await access(candidatePath)
    return true
  } catch {
    return false
  }
}
