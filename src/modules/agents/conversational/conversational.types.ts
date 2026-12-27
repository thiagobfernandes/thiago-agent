import type { AgentCustomToolType } from '../../../shared/agent-kit/domain/agent-tool.js'
import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { ConversationActionEnum } from './conversation-action.enum.js'
import { ConversationIntentEnum } from './conversation-intent.enum.js'
import { ConversationalDefinition } from './conversational.definition.js'
import { ProjectIntentEnum } from './project-intent.enum.js'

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
  // O plano em discussão é uma demanda do Atlas (e não um plano do próprio James): ajuste sem código vai para ele.
  pendingProjectPlan?: boolean
  // Preferências vigentes do dono no escopo da rodada (RM-017), já ordenadas e cortadas no orçamento.
  directives?: string
  // Decisões vigentes e o resumo mais recente do escopo da rodada (RM-018). Vem depois do estado confirmado.
  projectMemory?: string
  // Rodada do dono (conversa individual): acesso irrestrito à máquina e ferramentas do plano pessoal.
  ownerTurn?: boolean
  // Consultas operacionais só de leitura (diagnóstico, consumo, pendências), já limitadas ao escopo da rodada.
  diagnosticTools?: AgentCustomToolType[]
}

// O que o modelo devolve (anexo B). São sugestões: o resolvedor valida e decide a rota.
export type ConversationIntentOutputType = AgentOutputType<typeof ConversationalDefinition>

// Rota resolvida que os casos de uso consomem. `action` segue o contrato antigo até o roteamento central (RM-012).
// Decisões montadas pelo próprio backend (resposta gerenciada, especialista fora do escopo) não têm intenção do modelo.
export type ConversationDecisionType = Omit<ConversationIntentOutputType, 'intent'> & {
  intent?: ConversationIntentEnum
  action: ConversationActionEnum
  projectIntent?: ProjectIntentEnum
}

export type ResolvedConversationDecisionType = ConversationDecisionType & { intent: ConversationIntentEnum }
