import type { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import type { DevSessionStatusEnum } from '../enums/dev-session-status.enum.js'

export type DevSessionType = {
  id: string
  ownerId: string
  projectSlug: string
  projectName: string
  account: AgentAccountEnum
  workspacePath: string
  // Ausente quando a pasta do projeto não é um repositório git: a sessão trabalha direto nela.
  branch?: string
  claudeSessionId?: string
  status: DevSessionStatusEnum
  // Verdadeiro no banco sem rodada em memória = o processo caiu no meio.
  running: boolean
  // O WhatsApp pode reentregar a mesma mensagem depois de reconectar.
  handledMessageIds: string[]
  createdAt: Date
  updatedAt: Date
}

export type DevSessionChangesType = Partial<Pick<DevSessionType, 'claudeSessionId' | 'status' | 'running' | 'handledMessageIds'>>
