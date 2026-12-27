import { Injectable, Optional } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { AgentDefinitionType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { AgentExecutionResultType, AgentRunContextType } from '../../../shared/agent-kit/domain/agent-execution.type.js'
import { PersonalProfileTools } from '../profile/personal-profile.tools.js'
import { buildPrompt, buildPromptSection } from '../prompt-section.builder.js'
import { ConversationalDefinition } from './conversational.definition.js'
import { resolveConversationDecision } from './conversation-decision.resolver.js'
import { ConversationalInputType, ConversationIntentOutputType, ConversationTurnType, ResolvedConversationDecisionType } from './conversational.types.js'

const OWNER_MAX_TURNS = 40
const OWNER_ACCESS_PROMPT = [
  'Acesso total à máquina (só nesta conversa, com o dono, decisão dele): você tem Bash, Read, Write, Edit, WebSearch e WebFetch sem restrição, inclusive sudo e qualquer pasta. Isso vale acima de "você nunca altera nada".',
  "Quando ele pedir algo na máquina dele (instalar, limpar, abrir, consultar, mexer em arquivo ou serviço) que não seja demanda de um projeto da lista, faça você mesmo agora e conte em 'reply' o que fez e o resultado, com intenção 'chat'. Demanda de projeto da lista continua com o Atlas.",
].join('\n')
const DIAGNOSTIC_PROMPT =
  'Pergunta sobre o que está rodando, por que algo parou, quanto custou ou o que falta decidir: consulte a ferramenta diagnostico_operacional antes de responder. Cartão em desenvolvimento não prova que há agente trabalhando. Diga o que está confirmado e o que não dá para saber; não complete com suposição.'
const EMPTY_HISTORY_PLACEHOLDER = '(início da conversa)'
const NO_PENDING_PLAN_PLACEHOLDER = '(nenhum)'

@Injectable()
export class ConversationalAgent extends BaseAgent<ConversationalInputType, ConversationIntentOutputType> {
  protected readonly definition = ConversationalDefinition

  constructor(
    agentRuntime: AgentRuntimePort,
    @Optional() private readonly personalProfileTools?: PersonalProfileTools,
  ) {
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

  // Rodada do dono: acesso irrestrito à máquina (decisão dele, .claude/rules/09-james-acesso-irrestrito.md) e o plano pessoal.
  // Outro contato continua com o James só de leitura.
  protected definitionFor(conversationalInput: ConversationalInputType): AgentDefinitionType<ConversationIntentOutputType> {
    const diagnosticTools = conversationalInput.diagnosticTools ?? []
    if (!conversationalInput.ownerTurn)
      return diagnosticTools.length ? { ...this.definition, customTools: [...(this.definition.customTools ?? []), ...diagnosticTools] } : this.definition
    return {
      ...this.definition,
      unrestricted: true,
      maxTurns: OWNER_MAX_TURNS,
      systemPrompt: [this.definition.systemPrompt, OWNER_ACCESS_PROMPT, ...(diagnosticTools.length ? [DIAGNOSTIC_PROMPT] : [])].join('\n\n'),
      customTools: [...(this.definition.customTools ?? []), ...(this.personalProfileTools?.build() ?? []), ...diagnosticTools],
    }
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
