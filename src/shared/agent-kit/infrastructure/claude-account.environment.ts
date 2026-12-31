import path from 'node:path'
import type { Options } from '@anthropic-ai/claude-agent-sdk'
import { ExceptionStatusEnum } from '../../domain/enums/exception-status.enum.js'
import { DomainException } from '../../domain/exceptions/domain.exception.js'
import { AgentAccountEnum } from '../domain/agent-account.enum.js'

export type ClaudeAccountDirectoriesType = { AGENT_PERSONAL_CLAUDE_CONFIG_DIR?: string; AGENT_WORK_CLAUDE_CONFIG_DIR?: string }

// Cada conta (pessoal x trabalho) é um login diferente do Claude, guardado no CLAUDE_CONFIG_DIR, como nos aliases claude-dev/claude-work.
// A autenticação de integrações é exclusiva dos adapters do NOUS.
export function buildClaudeAccountEnvironment(
  agentName: string,
  directories: ClaudeAccountDirectoriesType,
  account: AgentAccountEnum = AgentAccountEnum.PERSONAL,
): NonNullable<Options['env']> {
  const claudeConfigDir = findClaudeConfigDirOrFail(agentName, directories, account)
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        /^(HOME|PATH|LANG|LC_\w+|USER|SHELL|TMPDIR|XDG_RUNTIME_DIR|TERM|TZ|NODE_EXTRA_CA_CERTS)$/.test(key) ||
        (account !== AgentAccountEnum.WORK && !claudeConfigDir && /^(ANTHROPIC_API_KEY|CLAUDE_CODE_OAUTH_TOKEN)$/.test(key)),
    ),
  )
  return claudeConfigDir ? { ...env, CLAUDE_CONFIG_DIR: claudeConfigDir } : env
}

// Sem diretório da conta de trabalho, rodar na conta pessoal usaria o login errado: melhor falhar.
function findClaudeConfigDirOrFail(agentName: string, directories: ClaudeAccountDirectoriesType, account: AgentAccountEnum): string | undefined {
  if (account === AgentAccountEnum.PERSONAL) return directories.AGENT_PERSONAL_CLAUDE_CONFIG_DIR || undefined
  if (!directories.AGENT_WORK_CLAUDE_CONFIG_DIR) {
    throw new DomainException(
      `run-agent-${agentName}`,
      'missing configuration',
      'AGENT_WORK_CLAUDE_CONFIG_DIR is required to run agents on the work account',
      ExceptionStatusEnum.INTERNAL,
    )
  }
  if (
    path.resolve(directories.AGENT_WORK_CLAUDE_CONFIG_DIR) ===
    path.resolve(directories.AGENT_PERSONAL_CLAUDE_CONFIG_DIR || path.join(process.env.HOME ?? '', '.claude'))
  )
    throw Error('Diretórios de login profissional e pessoal devem ser distintos')
  return directories.AGENT_WORK_CLAUDE_CONFIG_DIR
}
