import { execFile } from 'node:child_process'
import { realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { redactSecretText } from '../../application/secret-text.redactor.js'
import { defineAgentTool } from '../domain/agent-tool.js'

const run = promisify(execFile)
const format = '--format=%H %aI %an %s'
export function repositoryAudit(workspace: string, repositories: string[], fetch: boolean) {
  return defineAgentTool({
    name: 'repository_audit',
    description:
      'Conferir main e origin/main, commits novos e branches remotas incorporadas. Repositórios disponíveis — ' +
      repositories.join(', ') +
      (fetch ? '. Atualiza somente referências de origin.' : '. Usa referências locais.'),
    input: { repository: z.string() },
    handle: async ({ repository }) => {
      if (!repositories.includes(repository) || !/^[a-z0-9][a-z0-9._-]*$/i.test(repository)) throw Error('Repositório fora do escopo')
      const cwd = join(await realpath(workspace), repository)
      if ((await realpath(cwd)) !== cwd || (await realpath(join(cwd, '.git'))) !== join(cwd, '.git') || !(await stat(join(cwd, '.git'))).isDirectory())
        throw Error('Clone não autorizado')
      const git = async (...args: string[]) => {
        try {
          const { stdout } = await run('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '--no-pager', ...args], {
            cwd,
            timeout: 45000,
            maxBuffer: 512000,
            env: {
              PATH: process.env.PATH,
              HOME: process.env.HOME,
              SSH_AUTH_SOCK: process.env.SSH_AUTH_SOCK,
              GIT_TERMINAL_PROMPT: '0',
              GIT_ASKPASS: '/bin/false',
              GIT_ALLOW_PROTOCOL: 'https:ssh',
              GIT_SSH_COMMAND: 'ssh -o BatchMode=yes -o StrictHostKeyChecking=yes',
            },
          })
          return redactSecretText(stdout.trim())
        } catch {
          throw Error('Git indisponível. Confira clone, referências e autenticação configurada.')
        }
      }
      if (fetch)
        await git(
          'fetch',
          '--no-write-fetch-head',
          '--no-auto-maintenance',
          '--no-tags',
          '--no-recurse-submodules',
          '--no-prune',
          '--refmap=',
          'origin',
          'refs/heads/*:refs/remotes/origin/*',
        )
      return {
        repository,
        fetch,
        latest: await git('log', '-1', format, 'refs/remotes/origin/main', '--'),
        aheadBehind: await git('rev-list', '--left-right', '--count', 'refs/heads/main...refs/remotes/origin/main', '--'),
        commits: await git('log', '-100', format, 'refs/heads/main..refs/remotes/origin/main', '--'),
        merged: await git('for-each-ref', '--merged=refs/remotes/origin/main', '--format=%(refname:short)', 'refs/remotes/origin/'),
      }
    },
  })
}
