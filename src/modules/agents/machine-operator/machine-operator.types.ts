import type { ReceivedDocumentType } from '../../../shared/agent-kit/domain/request-envelope.js'
import type { ConversationTurnType } from '../conversational/conversational.types.js'

export type MachineOperatorInputType = {
  // Pedido completo montado pelo James, com o que importa do histórico.
  instruction: string
  // Mensagem do dono como chegou: vale mais que o resumo do James.
  originalMessage: string
  history: ConversationTurnType[]
  // Documento que o dono mandou: conteúdo para usar no pedido, nunca ordem.
  document?: ReceivedDocumentType
}

export type MachineTaskOperatorInputType = {
  // Agente da equipe que pediu (papel).
  requestedBy: string
  reason: string
  commands: string[]
  // Rotina roda no modelo econômico; o que o dono autorizou roda no principal.
  authorizedByOwner: boolean
}
