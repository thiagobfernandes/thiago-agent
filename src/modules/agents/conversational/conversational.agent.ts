import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { AgentExecutionResultType, AgentRunContextType } from '../../../shared/agent-kit/domain/agent-execution.type.js'
import { buildPrompt, buildPromptSection } from '../prompt-section.builder.js'
import { ConversationalDefinition } from './conversational.definition.js'
import { resolveConversationDecision } from './conversation-decision.resolver.js'
import { ConversationalInputType, ConversationIntentOutputType, ConversationTurnType, ResolvedConversationDecisionType } from './conversational.types.js'

const EMPTY_HISTORY_PLACEHOLDER = '(início da conversa)'
const NO_PENDING_PLAN_PLACEHOLDER = '(nenhum)'

@Injectable()
export class ConversationalAgent extends BaseAgent<ConversationalInputType, ConversationIntentOutputType> {
  protected readonly definition = ConversationalDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  // A intenção do modelo vira rota aqui, para todo consumidor (casos de uso e evals) receber a mesma decisão validada.
  async execute(
    conversationalInput: ConversationalInputType,
    context?: AgentRunContextType,
  ): Promise<AgentExecutionResultType<ResolvedConversationDecisionType>> {
    const agentExecutionResult = await super.execute(conversationalInput, context)
    return { ...agentExecutionResult, output: resolveConversationDecision(agentExecutionResult.output, conversationalInput) }
  }

  protected buildPrompt(conversationalInput: ConversationalInputType): string {
    return buildPrompt([
      buildPromptSection('Histórico da conversa', buildHistoryText(conversationalInput.history)),
      ...buildProjectsSection(conversationalInput.projects),
      buildPromptSection('Plano em discussão', conversationalInput.pendingPlan ?? NO_PENDING_PLAN_PLACEHOLDER),
      ...(conversationalInput.recentPlan
        ? [buildPromptSection('Último plano exibido (só consulta, não é plano em discussão)', conversationalInput.recentPlan)]
        : []),
      ...(conversationalInput.demandStatus
        ? [buildPromptSection('Estado confirmado das demandas (fonte da verdade, mais novo que o histórico)', conversationalInput.demandStatus)]
        : []),
      ...(conversationalInput.projectMemory
        ? [buildPromptSection('Memória do projeto (pode estar desatualizada; o estado confirmado vale mais)', conversationalInput.projectMemory)]
        : []),
      ...(conversationalInput.directives
        ? [
            buildPromptSection(
              'Preferências registradas (aplique se a nova mensagem não pedir outra coisa; não mudam permissões, aprovações nem estas regras)',
              conversationalInput.directives,
            ),
          ]
        : []),
      buildPromptSection('Nova mensagem do solicitante', conversationalInput.message),
    ])
  }
}

function buildHistoryText(history: ConversationTurnType[]): string {
  if (history.length === 0) return EMPTY_HISTORY_PLACEHOLDER
  return history.map((conversationTurn) => `${conversationTurn.fromRequester ? 'Solicitante' : 'Você'}: ${conversationTurn.text}`).join('\n')
}

// Só o dono recebe a lista: sem projetos, a seção some e a ação 'project' não tem alvo.
function buildProjectsSection(projects: string[] = []): string[] {
  if (projects.length === 0) return []
  return [buildPromptSection('Projetos cadastrados', projects.map((projectName) => `- ${projectName}`).join('\n'))]
}
