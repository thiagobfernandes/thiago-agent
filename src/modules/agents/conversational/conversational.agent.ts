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
  "Ação ou consulta na máquina ou nas ferramentas dele é sempre a intenção 'machine', mesmo citando um projeto da lista: rodar comando ou script, sincronizar ou configurar o Trello, instalar, abrir, limpar, mexer em arquivo, serviço, docker ou git, ver disco ou processo. Quem executa é o Hermes, que só faz isso. Não execute você mesmo, não peça plano nem aprovação e não mande ele rodar. Use as suas ferramentas só para consultar o que precisa para responder.",
  "Em 'question' vai a instrução completa e autocontida: o que fazer, onde, o identificador do projeto se houver e o que importa do histórico, sem acrescentar passo que ele não pediu. Em 'reply', uma frase curta.",
  "Não é 'machine': criar ou mudar código, planejar, documentar ou auditar projeto da lista ('request', com o Atlas); aprovar, cancelar ou retomar demanda (intenções próprias); reiniciar você ('restart'); arquivo ou mensagem para enviar pelo WhatsApp ('request').",
  "Exemplos: 'Roda o trello:sync da Orbita' → machine, question 'Rodar o trello:sync só do projeto orbita'. 'Roda você pô', logo depois de você dizer 'rode trello:sync' → machine, com o comando e o projeto em question. 'Quanto tem de espaço no disco?' → machine. 'Implementa o filtro na Orbita' → request, projectSlug orbita.",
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
