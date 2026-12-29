import { Injectable, Logger } from '@nestjs/common'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { buildQuestionPreview, HumanDecisionService } from '../../../project-management/index.js'
import { FindTaskJobStateUseCase, TaskJobStateEnum } from '../../../tasks/index.js'
import { ExecutionConditionEnum as Condition } from '../../domain/enums/execution-condition.enum.js'
import { ExecutionRecoveryActionEnum as Action } from '../../domain/enums/execution-recovery-action.enum.js'
import { buildResendRequest } from '../builders/execution-alert.builder.js'
import { ExecutionHealthRepositoryPort } from '../../domain/ports/execution-health.repository.port.js'
import { CostDimensionEnum, type ExecutionHealthType, type ExecutionSnapshotType } from '../../domain/types/execution-health.type.js'
import { buildExecutionHealthLimits, ExecutionHealthEnvironmentSchema } from '../../infrastructure/execution-health-environment.schema.js'
import {
  buildSection,
  buildTaskDiagnosis,
  describeAgent,
  describeCondition,
  describeCost,
  formatDuration,
  formatTime,
  sumCosts,
  UNAVAILABLE,
} from '../builders/diagnosis-text.builder.js'
import { buildTaskDetails } from '../builders/task-details.builder.js'
import { classifyExecution } from '../builders/execution-condition.classifier.js'

const TIMELINE_LIMIT = 12
const COST_LINES_LIMIT = 8
const PROBLEM_CONDITIONS: readonly Condition[] = [Condition.NO_PROGRESS, Condition.ORPHAN, Condition.ANSWER_INCOMPLETE, Condition.INCONSISTENT]

type ExecutionStatusType = { executionSnapshot: ExecutionSnapshotType; executionHealth: ExecutionHealthType; jobState?: TaskJobStateEnum }

// Diagnóstico só de leitura, montado do banco e da fila. Nenhum modelo participa: o que não foi registrado sai como indisponível.
@Injectable()
export class ExecutionDiagnosticsService {
  private readonly logger = new Logger(ExecutionDiagnosticsService.name)
  private readonly limits = buildExecutionHealthLimits(createEnvironment(ExecutionHealthEnvironmentSchema))

  constructor(
    private readonly executionHealthRepository: ExecutionHealthRepositoryPort,
    private readonly findTaskJobState: FindTaskJobStateUseCase,
    private readonly humanDecisions: HumanDecisionService,
  ) {}

  async describeTask(code: string, now = new Date()): Promise<string> {
    const executionSnapshot = await this.executionHealthRepository.findByTaskCode(code)
    if (!executionSnapshot?.projectTaskId) return `Não achei a tarefa ${code}.`
    const executionStatus = await this.resolveStatus(executionSnapshot, now)
    const [timeline, costs, tools, pendingDecision] = await Promise.all([
      this.executionHealthRepository.findTimeline(executionSnapshot.projectTaskId, TIMELINE_LIMIT),
      this.executionHealthRepository.findCosts({
        since: new Date(0),
        until: now,
        dimension: CostDimensionEnum.EXECUTION,
        projectTaskId: executionSnapshot.projectTaskId,
      }),
      executionSnapshot.executionTaskId ? this.executionHealthRepository.findToolUsage(executionSnapshot.executionTaskId) : [],
      this.humanDecisions.findPendingByTask(executionSnapshot.projectTaskId),
    ])
    const pendingQuestion = findOwnerRequest(executionStatus, pendingDecision?.question)
    return redactSecretText(buildTaskDiagnosis({ ...executionStatus, timeline, costs, tools, pendingQuestion, now }))
  }

  // Versão completa do que o dono recebeu resumido. Sem etapa registrada, o completo é o plano.
  async describeTaskDetails(code: string): Promise<string> {
    const taskDetails = await this.executionHealthRepository.findTaskDetails(code)
    return taskDetails ? redactSecretText(buildTaskDetails(taskDetails)) : `Não achei a tarefa ${code}.`
  }

  async findCondition(code: string, now = new Date()): Promise<Condition | undefined> {
    const executionSnapshot = await this.executionHealthRepository.findByTaskCode(code)
    return executionSnapshot && (await this.resolveStatus(executionSnapshot, now)).executionHealth.condition
  }

  // Sem código na pergunta ("por que essa tarefa está demorando?"): só responde direto se houver uma única em andamento.
  async describeCurrentTask(now = new Date()): Promise<string> {
    const openTasks = (await this.findOpenStatuses(now)).filter(({ executionSnapshot }) => executionSnapshot.code && executionSnapshot.executionTaskId)
    if (openTasks.length === 1) return this.describeTask(openTasks[0].executionSnapshot.code as string, now)
    if (!openTasks.length) return 'Não tem tarefa em andamento agora.'
    return ['Tem mais de uma em andamento. De qual você quer o diagnóstico?', ...openTasks.map(describeStatusLine)].join('\n')
  }

  async describeActiveAgents(now = new Date()): Promise<string> {
    const agents = await this.executionHealthRepository.findRunningAgents()
    if (!agents.length) return 'Nenhum agente rodando agora.'
    return ['*Agentes rodando agora*', ...agents.map((agent) => `• ${agent.taskCode ? agent.taskCode + ' · ' : ''}${describeAgent(agent, now)}`)].join('\n')
  }

  async describePendingDecisions(now = new Date()): Promise<string> {
    const pendingDecisions = await this.humanDecisions.findPending()
    const registeredCodes = new Set(pendingDecisions.map(({ task }) => task.code))
    const unregistered = (await this.humanDecisions.findBlockedWithoutDecision()).filter((task) => !registeredCodes.has(task.code))
    if (!pendingDecisions.length && !unregistered.length) return 'Nenhuma decisão sua pendente.'
    return redactSecretText(
      [
        '*Esperando você*',
        ...pendingDecisions.map(
          ({ humanDecision, task }) =>
            `• ${task.code} (há ${formatDuration(now.getTime() - humanDecision.createdAt.getTime())}): ${buildQuestionPreview(humanDecision.question)}`,
        ),
        ...unregistered.map(
          (task) => `• ${task.code} (parada, sem pergunta registrada): ${buildQuestionPreview(task.blockedReason ?? 'motivo ' + UNAVAILABLE)}`,
        ),
        '',
        'Responde citando a mensagem ou com o código.',
      ].join('\n'),
    )
  }

  async describeTasksWithoutProgress(now = new Date()): Promise<string> {
    const problems = (await this.findOpenStatuses(now)).filter(({ executionHealth }) => PROBLEM_CONDITIONS.includes(executionHealth.condition))
    if (!problems.length) return 'Nenhuma tarefa travada ou sem avanço. (Tarefa esperando você ou o Trello não entra nessa lista.)'
    return ['*Sem avanço*', ...problems.map(describeStatusLine)].join('\n')
  }

  async describeConsumption(since: Date, periodLabel: string, dimension?: CostDimensionEnum, now = new Date()): Promise<string> {
    const [byProject, byDimension] = await Promise.all([
      this.executionHealthRepository.findCosts({ since, until: now, dimension: CostDimensionEnum.PROJECT }),
      this.executionHealthRepository.findCosts({ since, until: now, dimension: dimension ?? CostDimensionEnum.AGENT }),
    ])
    if (!byProject.length) return `Nenhum consumo registrado ${periodLabel}.`
    const describeLine = (cost: (typeof byProject)[number]) => `${cost.label}: ${describeCost(cost)}`
    return [
      `*Consumo ${periodLabel}*`,
      describeCost(sumCosts(byProject)),
      ...buildSection('Por projeto', byProject.slice(0, COST_LINES_LIMIT).map(describeLine)),
      ...buildSection(`Por ${DIMENSION_LABELS[dimension ?? CostDimensionEnum.AGENT]}`, byDimension.slice(0, COST_LINES_LIMIT).map(describeLine)),
      '',
      'Valores são estimativa do SDK, não cobrança. Custo por ferramenta não é medido.',
    ].join('\n')
  }

  async describeTaskConsumption(code: string, now = new Date()): Promise<string> {
    const executionSnapshot = await this.executionHealthRepository.findByTaskCode(code)
    if (!executionSnapshot?.projectTaskId) return `Não achei a tarefa ${code}.`
    const costQuery = { since: new Date(0), until: now, projectTaskId: executionSnapshot.projectTaskId }
    const [byExecution, byAgent] = await Promise.all([
      this.executionHealthRepository.findCosts({ ...costQuery, dimension: CostDimensionEnum.EXECUTION }),
      this.executionHealthRepository.findCosts({ ...costQuery, dimension: CostDimensionEnum.AGENT }),
    ])
    if (!byExecution.length) return `${code}: consumo ${UNAVAILABLE}, nenhum agente registrado.`
    return [
      `*Consumo da ${code}*`,
      describeCost(sumCosts(byExecution)),
      ...buildSection(
        'Por execução',
        byExecution.map((cost) => `${cost.label}: ${describeCost(cost)}`),
      ),
      ...buildSection(
        'Por agente',
        byAgent.map((cost) => `${cost.label}: ${describeCost(cost)}`),
      ),
    ].join('\n')
  }

  async describeRecoveries(since: Date, now = new Date()): Promise<string[]> {
    return (await this.executionHealthRepository.findRecoveriesSince(since)).map((executionRecovery) => {
      const subject = executionRecovery.taskCode ?? executionRecovery.executionTaskId.slice(0, 8)
      return `${formatTime(executionRecovery.createdAt, now)} ${subject}: ${RECOVERY_TEXT[executionRecovery.action]}`
    })
  }

  async describeSystemHealth(now = new Date()): Promise<string> {
    const [statuses, agents, pendingDecisions] = await Promise.all([
      this.findOpenStatuses(now),
      this.executionHealthRepository.findRunningAgents(),
      this.humanDecisions.findPending(),
    ])
    const queueReadable = statuses.every(({ executionSnapshot, jobState }) => !executionSnapshot.executionTaskId || jobState)
    const problems = statuses.filter(({ executionHealth }) => PROBLEM_CONDITIONS.includes(executionHealth.condition))
    return [
      '*Saúde do sistema*',
      '• banco: respondendo',
      `• fila: ${queueReadable ? 'respondendo' : UNAVAILABLE}`,
      `• agentes rodando: ${agents.length}`,
      `• tarefas abertas: ${statuses.length}, com problema: ${problems.length}`,
      `• decisões suas pendentes: ${pendingDecisions.length}`,
      ...problems.map(describeStatusLine),
    ].join('\n')
  }

  async describePeriod(since: Date, periodLabel: string, extraSections: string[] = [], now = new Date()): Promise<string> {
    const [flowMetrics, statuses, recoveries, costs, pendingDecisions] = await Promise.all([
      this.executionHealthRepository.findFlowMetrics(since),
      this.findOpenStatuses(now),
      this.describeRecoveries(since, now),
      this.executionHealthRepository.findCosts({ since, until: now, dimension: CostDimensionEnum.TASK }),
      this.humanDecisions.findPending(),
    ])
    const averageWait = flowMetrics.averageHumanWaitMs === undefined ? UNAVAILABLE : formatDuration(flowMetrics.averageHumanWaitMs)
    return [
      `*Relatório ${periodLabel}*`,
      `• execuções encerradas: ${flowMetrics.finishedTasks}, tarefas entregues: ${flowMetrics.deliveredTasks}, com retrabalho: ${flowMetrics.reworkedTasks}`,
      `• decisões suas respondidas: ${flowMetrics.answeredDecisions}, espera média: ${averageWait}`,
      `• consumo: ${costs.length ? describeCost(sumCosts(costs)) : 'nenhum registrado'}`,
      ...buildSection(
        'Em andamento',
        statuses.filter(({ executionSnapshot }) => executionSnapshot.executionTaskId).map((status) => describeStatusLine(status).slice(2)),
      ),
      ...buildSection('Resolvido ou avisado pelo vigia', recoveries),
      ...extraSections,
      ...buildSection(
        'Esperando você',
        pendingDecisions.map(({ humanDecision, task }) => `${task.code}: ${buildQuestionPreview(humanDecision.question)}`),
      ),
    ].join('\n')
  }

  private async findOpenStatuses(now: Date): Promise<ExecutionStatusType[]> {
    const openExecutions = await this.executionHealthRepository.findOpenExecutions()
    return Promise.all(openExecutions.map((executionSnapshot) => this.resolveStatus(executionSnapshot, now)))
  }

  private async resolveStatus(executionSnapshot: ExecutionSnapshotType, now: Date): Promise<ExecutionStatusType> {
    const jobState = executionSnapshot.executionTaskId ? await this.findJobStateSafely(executionSnapshot.executionTaskId) : undefined
    return { executionSnapshot, jobState, executionHealth: classifyExecution(executionSnapshot, jobState, this.limits, now) }
  }

  // Redis fora do ar não derruba o diagnóstico: o estado da fila sai como indisponível.
  private async findJobStateSafely(executionTaskId: string): Promise<TaskJobStateEnum | undefined> {
    try {
      return await this.findTaskJobState.execute(executionTaskId)
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.EXECUTION_WATCHDOG_FAILED, message: 'queue state unavailable', error })
      return undefined
    }
  }
}

function findOwnerRequest({ executionSnapshot, executionHealth }: ExecutionStatusType, question?: string): string | undefined {
  if (executionHealth.condition === Condition.ANSWER_INCOMPLETE) return buildResendRequest(executionSnapshot.code as string)
  return executionHealth.condition === Condition.WAITING_HUMAN ? (question ?? executionSnapshot.blockedReason) : undefined
}

const DIMENSION_LABELS: Record<CostDimensionEnum, string> = {
  [CostDimensionEnum.ACCOUNT]: 'conta',
  [CostDimensionEnum.PROJECT]: 'projeto',
  [CostDimensionEnum.DEMAND]: 'demanda',
  [CostDimensionEnum.TASK]: 'tarefa',
  [CostDimensionEnum.EXECUTION]: 'execução',
  [CostDimensionEnum.AGENT]: 'agente',
  [CostDimensionEnum.PROVIDER]: 'provedor',
  [CostDimensionEnum.MODEL]: 'modelo',
  [CostDimensionEnum.OPERATION]: 'operação',
}

const RECOVERY_TEXT: Record<Action, string> = {
  [Action.REQUEUED]: 'execução sem nada rodando, recoloquei na fila',
  [Action.ESCALATED]: 'não dava para resolver sozinho, te avisei',
  [Action.NO_PROGRESS_ALERTED]: 'sem avanço, te avisei (não interrompi)',
}

function describeStatusLine({ executionSnapshot, executionHealth }: ExecutionStatusType): string {
  return `• ${executionSnapshot.code ?? executionSnapshot.executionTaskId?.slice(0, 8)}: ${describeCondition(executionHealth.condition)}`
}
