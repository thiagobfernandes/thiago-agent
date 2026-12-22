import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { ConversationalDefinition } from './conversational.definition.js'

export type ConversationTurnType = {
  fromRequester: boolean
  text: string
}

export type ConversationalInputType = {
  message: string
  history: ConversationTurnType[]
  pendingPlan?: string
  // Último plano exibido, já aprovado ou fechado. Só para consultar e resumir; não é plano em discussão.
  recentPlan?: string
  // Estado confirmado pelo backend (tarefas, revisão, último evento, cartão). Fonte da verdade para perguntas de andamento.
  demandStatus?: string
  projects?: string[]
}

export type ConversationDecisionType = AgentOutputType<typeof ConversationalDefinition>
