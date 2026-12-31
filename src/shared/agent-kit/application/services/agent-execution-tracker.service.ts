import { redactSecretText } from '../../../application/secret-text.redactor.js'
import { activity, type Observation } from '../../domain/activity.js'
import { Injectable, Logger } from '@nestjs/common'
import { LogEventEnum } from '../../../observability/logger/log-event.enum.js'
import { LogFieldsType } from '../../../observability/logger/log-fields.type.js'
import { AgentExecutionEventTypeEnum } from '../../domain/agent-execution-event-type.enum.js'
import { AgentExecutionEventEntity } from '../../domain/agent-execution-event.entity.js'
import { AgentExecutionMetricsType } from '../../domain/agent-execution-metrics.type.js'
import { AgentExecutionEntity, StartAgentExecutionPropsType } from '../../domain/agent-execution.entity.js'
import { AgentExecutionRepositoryPort } from '../ports/agent-execution.repository.port.js'

const HEARTBEAT_INTERVAL_MS = 30_000
const PROGRESS_THROTTLE_MS = 15_000

export type AgentApiRetryType = {
  attempt: number
  maxRetries: number
  errorStatus: number | null
  error: string
}

@Injectable()
export class AgentExecutionTrackerService {
  private readonly logger = new Logger(AgentExecutionTrackerService.name)

  // Último progresso gravado por execução em andamento neste processo.
  private readonly progressByExecution = new Map<string, number>()

  constructor(private readonly agentExecutionRepository: AgentExecutionRepositoryPort) {}

  // Sinal de vida enquanto a execução roda. Diz só que o processo está vivo; progresso é registrado à parte.
  async runWithHeartbeat<Result>(agentExecutionEntity: AgentExecutionEntity, run: () => Promise<Result>): Promise<Result> {
    await this.recordSignal(agentExecutionEntity, new Date())
    const heartbeatTimer = setInterval(() => void this.recordSignal(agentExecutionEntity), HEARTBEAT_INTERVAL_MS)
    heartbeatTimer.unref()
    try {
      return await run()
    } finally {
      clearInterval(heartbeatTimer)
      this.progressByExecution.delete(agentExecutionEntity.id)
    }
  }

  async recordProgress(agentExecutionEntity: AgentExecutionEntity): Promise<void> {
    const now = new Date()
    if (now.getTime() - (this.progressByExecution.get(agentExecutionEntity.id) ?? 0) < PROGRESS_THROTTLE_MS) return
    await this.recordSignal(agentExecutionEntity, now)
  }

  async start(startAgentExecutionProps: StartAgentExecutionPropsType): Promise<AgentExecutionEntity> {
    const agentExecutionEntity = AgentExecutionEntity.start(startAgentExecutionProps)
    await this.saveWithEvent(agentExecutionEntity, AgentExecutionEventTypeEnum.STARTED, 'agent execution started')
    this.logger.log(this.buildLogFields(LogEventEnum.AGENT_EXECUTION_STARTED, agentExecutionEntity))
    return agentExecutionEntity
  }

  async recordSession(agentExecutionEntity: AgentExecutionEntity, sessionId: string, model: string): Promise<void> {
    agentExecutionEntity.initializeSession(sessionId, model)
    await this.saveWithEvent(agentExecutionEntity, AgentExecutionEventTypeEnum.SESSION_INITIALIZED, 'agent session initialized', { model })
    this.logger.log(this.buildLogFields(LogEventEnum.AGENT_SESSION_INITIALIZED, agentExecutionEntity))
  }

  /** Só o nome da ferramenta (e da skill): o input pode conter código, caminhos ou dados do usuário. */
  async recordToolRequest(agentExecutionEntity: AgentExecutionEntity, toolName: string, skillName?: string): Promise<void> {
    await this.appendEvent(
      agentExecutionEntity,
      AgentExecutionEventTypeEnum.TOOL_REQUESTED,
      'tool requested',
      skillName ? { toolName, skillName } : { toolName },
    )
    this.logger.debug({ ...this.buildLogFields(LogEventEnum.AGENT_TOOL_REQUESTED, agentExecutionEntity), toolName, skillName })
  }

  private readonly dropped = new Set<string>()
  private reportGap(id: string) {
    if (this.dropped.size >= 32 || this.dropped.has(id)) return
    this.dropped.add(id)
    this.tail = this.tail
      .then(() => this.agentExecutionRepository.appendAction?.(id, activity({ id: 'overflow', phase: 'dropped' })))
      .catch(() => undefined)
      .finally(() => this.dropped.delete(id))
  }
  private pending = 0
  private tail = Promise.resolve()
  observe(execution: AgentExecutionEntity, event: Observation) {
    if (this.pending >= 128) {
      this.reportGap(execution.id)
      return
    }
    try {
      const safe = activity(event)
      this.pending++
      this.tail = this.tail
        .then(() => this.agentExecutionRepository.appendAction?.(execution.id, safe))
        .catch(() => this.reportGap(execution.id))
        .finally(() => {
          this.pending--
        })
    } catch {
      /* telemetry is optional */
    }
  }
  async recordApiRetry(agentExecutionEntity: AgentExecutionEntity, agentApiRetry: AgentApiRetryType): Promise<void> {
    agentApiRetry = { ...agentApiRetry, error: agentApiRetry.error && redactSecretText(agentApiRetry.error) }
    await this.appendEvent(agentExecutionEntity, AgentExecutionEventTypeEnum.API_RETRY, 'model api retry', { ...agentApiRetry })
    this.logger.warn({ ...this.buildLogFields(LogEventEnum.AGENT_API_RETRY, agentExecutionEntity), ...agentApiRetry })
  }

  async complete(agentExecutionEntity: AgentExecutionEntity, agentExecutionMetrics: AgentExecutionMetricsType): Promise<void> {
    agentExecutionEntity.complete(agentExecutionMetrics)
    await this.saveWithEvent(agentExecutionEntity, AgentExecutionEventTypeEnum.COMPLETED, 'agent execution completed')
    this.logger.log(this.buildLogFields(LogEventEnum.AGENT_EXECUTION_COMPLETED, agentExecutionEntity))
  }

  async fail(agentExecutionEntity: AgentExecutionEntity, errorMessage: string, agentExecutionMetrics?: AgentExecutionMetricsType): Promise<void> {
    errorMessage = redactSecretText(errorMessage)
    agentExecutionEntity.fail(errorMessage, agentExecutionMetrics)
    await this.saveWithEvent(agentExecutionEntity, AgentExecutionEventTypeEnum.FAILED, 'agent execution failed')
    this.logger.error({ ...this.buildLogFields(LogEventEnum.AGENT_EXECUTION_FAILED, agentExecutionEntity), error: errorMessage })
  }

  private async recordSignal(agentExecutionEntity: AgentExecutionEntity, progressAt?: Date): Promise<void> {
    if (progressAt) this.progressByExecution.set(agentExecutionEntity.id, progressAt.getTime())
    await this.persistSafely(agentExecutionEntity, () =>
      this.agentExecutionRepository.recordSignal(agentExecutionEntity.id, { heartbeatAt: new Date(), progressAt }),
    )
  }

  private async saveWithEvent(
    agentExecutionEntity: AgentExecutionEntity,
    eventType: AgentExecutionEventTypeEnum,
    message: string,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    await this.persistSafely(agentExecutionEntity, async () => {
      await this.agentExecutionRepository.save(agentExecutionEntity)
      await this.agentExecutionRepository.appendEvent(this.buildEvent(agentExecutionEntity, eventType, message, metadata))
    })
  }

  private async appendEvent(
    agentExecutionEntity: AgentExecutionEntity,
    eventType: AgentExecutionEventTypeEnum,
    message: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    await this.persistSafely(agentExecutionEntity, () =>
      this.agentExecutionRepository.appendEvent(this.buildEvent(agentExecutionEntity, eventType, message, metadata)),
    )
  }

  private async persistSafely(agentExecutionEntity: AgentExecutionEntity, persist: () => Promise<void>): Promise<void> {
    try {
      await persist()
    } catch (error) {
      this.logger.error({ event: LogEventEnum.TELEMETRY_PERSISTENCE_FAILED, executionId: agentExecutionEntity.id, error })
    }
  }

  private buildEvent(
    agentExecutionEntity: AgentExecutionEntity,
    eventType: AgentExecutionEventTypeEnum,
    message: string,
    metadata: Record<string, unknown>,
  ): AgentExecutionEventEntity {
    return AgentExecutionEventEntity.create({ executionId: agentExecutionEntity.id, eventType, message, metadata })
  }

  private buildLogFields(event: LogEventEnum, agentExecutionEntity: AgentExecutionEntity): LogFieldsType {
    return {
      event,
      executionId: agentExecutionEntity.id,
      taskId: agentExecutionEntity.taskId,
      sessionId: agentExecutionEntity.sessionId,
      agentId: agentExecutionEntity.agentId,
      agentRole: agentExecutionEntity.agentRole,
      provider: agentExecutionEntity.provider,
      model: agentExecutionEntity.model,
      status: agentExecutionEntity.status,
      durationMs: agentExecutionEntity.durationMs,
      turns: agentExecutionEntity.turns,
      ...agentExecutionEntity.tokenUsage,
      totalTokens: agentExecutionEntity.totalTokens,
      estimatedCostUsd: agentExecutionEntity.estimatedCostUsd,
    }
  }
}
