import { randomUUID } from 'node:crypto'
import { Injectable, OnModuleInit } from '@nestjs/common'
import { z } from 'zod'
import { AgentToolProviderPort, type AgentToolRequestType } from '../../../shared/agent-kit/application/ports/agent-tool-provider.port.js'
import { AgentToolProviderRegistry } from '../../../shared/agent-kit/application/services/agent-tool-provider.registry.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import { type AgentCustomToolType, defineAgentTool } from '../../../shared/agent-kit/domain/agent-tool.js'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { CorrelationContext } from '../../../shared/observability/context/correlation-context.js'
import { OutboxService } from '../../../shared/outbox/index.js'
import { type AdviceType, ArgosAdvisorService } from '../application/services/argos-advisor.service.js'
import { ArgosEnvironmentSchema } from './argos-environment.schema.js'

export const ARGOS_ADVISOR_TOOL_NAME = 'perguntar_ao_argos'

const ASKING_ROLES: ReadonlySet<AgentRoleEnum> = new Set([
  AgentRoleEnum.SUPERVISOR,
  AgentRoleEnum.DEVELOPER,
  AgentRoleEnum.REVIEWER,
  AgentRoleEnum.DOCUMENTATION,
])
const LIMIT_REACHED = 'NÃO CONSULTADO: limite de perguntas ao Argos nesta etapa. Se a dúvida bloqueia, registre como pergunta ao dono.'
const UNAVAILABLE = 'O Argos não respondeu. Se a dúvida bloqueia, registre como pergunta ao dono; senão, siga com a premissa mais segura e diga qual foi.'

// O agente pergunta ao Argos no meio do trabalho (ARGOS_ADVISOR_TOOL), em vez de fechar a etapa travado e refazê-la depois.
// Mesmas regras do consultor: só tarefa aprovada com cartão, assunto do dono nunca é respondido, evidência conferida, dono avisado.
@Injectable()
export class ArgosAdvisorAgentToolProvider extends AgentToolProviderPort implements OnModuleInit {
  private readonly environment = createEnvironment(ArgosEnvironmentSchema)

  constructor(
    private readonly agentToolProviderRegistry: AgentToolProviderRegistry,
    private readonly argosAdvisor: ArgosAdvisorService,
    private readonly outbox: OutboxService,
  ) {
    super()
  }

  onModuleInit(): void {
    this.agentToolProviderRegistry.register(this)
  }

  buildTools(agentToolRequest: AgentToolRequestType): AgentCustomToolType[] {
    const { correlation, agentRole } = agentToolRequest
    if (!this.environment.ARGOS_ADVISOR_TOOL || !this.environment.ARGOS_ADVISOR_ENABLED || !ASKING_ROLES.has(agentRole)) return []
    if (!correlation.policy?.approved || !correlation.trelloCardId || !correlation.taskId) return []
    let calls = 0
    const argosAdvisorTool = defineAgentTool({
      name: ARGOS_ADVISOR_TOOL_NAME,
      description:
        'Pergunta ao Argos, o consultor técnico, antes de parar com pergunta ao dono ou de assumir algo incerto. ' +
        'Ele lê o projeto e responde com evidência (arquivo:linha). Não responde assunto do dono: aprovação, gasto, prazo, credencial, instalação, push, deploy, exclusão. ' +
        'Uma dúvida por chamada, específica.',
      input: {
        pergunta: z.string().trim().min(5).max(600),
        contexto: z.string().trim().max(1500).optional().describe('O que você já sabe e o que tentou.'),
      },
      handle: async ({ pergunta, contexto }) => {
        calls += 1
        if (calls > this.environment.ARGOS_ADVISOR_TOOL_MAX_CALLS) return LIMIT_REACHED
        return this.ask(agentToolRequest, pergunta, contexto ?? '')
      },
    })
    return [argosAdvisorTool as AgentCustomToolType]
  }

  // O contexto assíncrono não chega garantido ao handler da ferramenta: o escopo de quem pediu vai explícito.
  private async ask({ correlation, workspacePath, agentName }: AgentToolRequestType, question: string, context: string): Promise<string> {
    const advice = await CorrelationContext.run(correlation, () =>
      this.argosAdvisor.advise({
        taskId: correlation.taskId!,
        workspacePath,
        readablePaths: [],
        request: context,
        planSummary: '',
        askedBy: agentName,
        questions: [question],
      }),
    )
    if (!advice) return UNAVAILABLE
    await this.noticeOwnerSafely(advice, agentName)
    return formatAdvice(advice)
  }

  // O dono sempre vê o que foi respondido no lugar dele, para poder discordar.
  private async noticeOwnerSafely(advice: AdviceType, agentName: string): Promise<void> {
    if (!advice.resolved.length) return
    const lines = advice.resolved.map(({ question, answer }) => `*Dúvida:* ${question}\n*Resposta:* ${answer}`)
    await this.outbox
      .enqueue({
        target: 'owner',
        operation: 'message',
        idempotencyKey: 'argos-tool:' + randomUUID(),
        payload: {
          text: [`👁️ *O Argos respondeu uma dúvida do ${agentName} por você*`, ...lines, 'Se discordar, me manda a correção com o código da tarefa.'].join(
            '\n\n',
          ),
        },
      })
      .catch(() => undefined)
  }
}

function formatAdvice({ resolved, pending }: AdviceType): string {
  if (resolved.length) {
    const [{ answer, evidence }] = resolved
    return [`RESPOSTA DO ARGOS: ${answer}`, `Evidência: ${evidence.join(', ')}`, 'Confira o trecho antes de editar.'].join('\n')
  }
  return [
    'SEM RESPOSTA DO ARGOS: é assunto do dono ou não há evidência no projeto.',
    ...pending.map((pendingQuestion) => `- ${pendingQuestion}`),
    'Se a dúvida bloqueia, registre como pergunta ao dono.',
  ].join('\n')
}
