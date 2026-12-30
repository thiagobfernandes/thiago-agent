import { Injectable } from '@nestjs/common'
import { z } from 'zod'
import { type AgentCustomToolType, defineAgentTool } from '../../../../shared/agent-kit/domain/agent-tool.js'
import { ArgosService } from '../../../argos/index.js'
import { CostDimensionEnum, ExecutionDiagnosticsService } from '../../../execution-health/index.js'
import type { OperationalCommandType } from './operational-command.parser.js'

const DAY_MS = 86_400_000
const SAO_PAULO_OFFSET = '-03:00'
const HIDDEN_BY_SCOPE = 'Isso envolve projeto fora do escopo desta conversa. Diga ao dono para pedir direto, com o código da tarefa.'

const DETAILS_WITHOUT_CODE = 'Detalhes de qual tarefa? Me manda com o código, tipo: detalhes ORB-045.'

const QUERY_KINDS = [
  'task_diagnosis',
  'task_details',
  'active_agents',
  'pending_decisions',
  'without_progress',
  'system_health',
  'autonomous_actions',
  'argos_reviews',
  'night_report',
  'consumption',
] as const

// Uma porta só para as consultas operacionais: comando direto do dono no WhatsApp e ferramenta do James dão a mesma resposta.
@Injectable()
export class OperationalQueryService {
  constructor(
    private readonly executionDiagnostics: ExecutionDiagnosticsService,
    private readonly argos: ArgosService,
  ) {}

  async answer(operationalCommand: OperationalCommandType, now = new Date()): Promise<string> {
    const midnight = findMidnight(now)
    switch (operationalCommand.kind) {
      case 'task_diagnosis':
        return operationalCommand.code
          ? this.executionDiagnostics.describeTask(operationalCommand.code, now)
          : this.executionDiagnostics.describeCurrentTask(now)
      case 'task_details':
        return operationalCommand.code ? this.executionDiagnostics.describeTaskDetails(operationalCommand.code) : DETAILS_WITHOUT_CODE
      case 'active_agents':
        return this.executionDiagnostics.describeActiveAgents(now)
      case 'pending_decisions':
        return this.executionDiagnostics.describePendingDecisions(now)
      case 'without_progress':
        return this.executionDiagnostics.describeTasksWithoutProgress(now)
      case 'system_health':
        return this.executionDiagnostics.describeSystemHealth(now)
      case 'argos_reviews':
        return this.describeArgos(new Date(now.getTime() - 7 * DAY_MS))
      case 'autonomous_actions':
        return this.describeAutonomousActions(new Date(now.getTime() - DAY_MS), now)
      case 'night_report':
        return this.executionDiagnostics.describePeriod(midnight, 'desde a meia-noite', await this.buildArgosSection(midnight), now)
      case 'consumption':
        return this.describeConsumption(operationalCommand, midnight, now)
    }
  }

  // Ferramenta do James. O resultado entra no prompt, então respeita o escopo da rodada como o resto do contexto.
  buildTools(isVisible: (text: string) => boolean): AgentCustomToolType[] {
    const diagnosticTool = defineAgentTool({
      name: 'diagnostico_operacional',
      description:
        'Consulta oficial e só de leitura da operação: diagnóstico de uma tarefa (task_diagnosis com o código), plano e entrega completos de uma tarefa (task_details com o código), agentes rodando, decisões pendentes do dono, tarefas sem avanço, saúde do sistema, o que foi resolvido sozinho, revisões do Argos, relatório da madrugada e consumo de tokens e custo.',
      input: {
        consulta: z.enum(QUERY_KINDS),
        codigo: z.string().max(20).optional().describe('Código da tarefa, para task_diagnosis, task_details e consumption.'),
        dias: z.number().int().min(1).max(30).optional().describe('Período do consumo. Padrão 1 (hoje).'),
        dimensao: z.enum(CostDimensionEnum).optional(),
      },
      handle: async ({ consulta, codigo, dias, dimensao }) => {
        const text = await this.answer({ kind: consulta, code: codigo?.toUpperCase(), days: dias ?? 1, dimension: dimensao } as OperationalCommandType)
        return isVisible(text) ? text : HIDDEN_BY_SCOPE
      },
    })
    return [diagnosticTool as AgentCustomToolType]
  }

  private async describeConsumption(command: Extract<OperationalCommandType, { kind: 'consumption' }>, midnight: Date, now: Date): Promise<string> {
    if (command.code) return this.executionDiagnostics.describeTaskConsumption(command.code, now)
    const isToday = command.days <= 1
    const since = isToday ? midnight : new Date(now.getTime() - command.days * DAY_MS)
    return this.executionDiagnostics.describeConsumption(since, isToday ? 'de hoje' : `dos últimos ${command.days} dias`, command.dimension, now)
  }

  private async describeArgos(since: Date): Promise<string> {
    const reviews = await this.argos.describeRecent(since)
    const mode = `Modo atual do Argos: ${this.argos.mode}.`
    return reviews.length
      ? [`*Argos, últimos 7 dias*`, ...reviews.map((review) => '• ' + review), '', mode].join('\n')
      : `Nenhuma revisão do Argos nos últimos 7 dias. ${mode}`
  }

  private async describeAutonomousActions(since: Date, now: Date): Promise<string> {
    const recoveries = await this.executionDiagnostics.describeRecoveries(since, now)
    const sections = [...recoveries.map((recovery) => '• ' + recovery), ...(await this.buildArgosSection(since))]
    return sections.length ? ['*Últimas 24 h, sem você*', ...sections].join('\n') : 'Nas últimas 24 h o vigia não precisou intervir.'
  }

  private async buildArgosSection(since: Date): Promise<string[]> {
    const reviews = await this.argos.describeRecent(since)
    return reviews.length ? ['', '*Argos*', ...reviews.map((review) => '• ' + review)] : []
  }
}

// São Paulo não tem horário de verão desde 2019: o deslocamento é fixo.
function findMidnight(now: Date): Date {
  const day = now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  return new Date(`${day}T00:00:00${SAO_PAULO_OFFSET}`)
}
