import { AgentMessageTypeEnum } from '../../domain/enums/agent-message-type.enum.js'

export type SendAgentMessageDTO = {
  projectId?: string
  projectTaskId?: string
  taskCode?: string
  executionId?: string
  correlationId: string
  causationId?: string
  senderAgentId: string
  recipientAgentId?: string
  type: AgentMessageTypeEnum
  content: string
  internalContent?: string
  requiresResponse?: boolean
  // Mesma chave = mesma mensagem: reenvio por retentativa ou evento repetido é ignorado.
  dedupeKey?: string
  // Canal externo (id ou nome) e chave da thread; sem canal a mensagem fica só no NOUS.
  externalChannel?: string
  threadKey?: string
}
