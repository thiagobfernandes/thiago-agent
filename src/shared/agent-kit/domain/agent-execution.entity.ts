import { randomUUID } from 'node:crypto'
import { ExceptionStatusEnum } from '../../domain/enums/exception-status.enum.js'
import { BaseEntity } from '../../domain/entities/base.entity.js'
import { DomainException } from '../../domain/exceptions/domain.exception.js'
import { AgentExecutionStatusEnum } from './agent-execution-status.enum.js'
import { AgentExecutionMetricsType, AgentTokenUsageType, EMPTY_TOKEN_USAGE } from './agent-execution-metrics.type.js'
import { AgentProviderEnum } from './agent-provider.enum.js'
import { AgentRoleEnum } from './agent-role.enum.js'

const MAX_ERROR_MESSAGE_LENGTH = 2000

export type AgentExecutionPropsType = {
  id: string
  taskId?: string
  agentId: string
  agentRole: AgentRoleEnum
  provider: AgentProviderEnum
  model?: string
  sessionId?: string
  status: AgentExecutionStatusEnum
  startedAt: Date
  finishedAt?: Date
  durationMs?: number
  durationApiMs?: number
  turns?: number
  tokenUsage: AgentTokenUsageType
  estimatedCostUsd: number
  errorMessage?: string
  metadata: Record<string, unknown>
  createdAt: Date
  updatedAt: Date
}

export type StartAgentExecutionPropsType = Pick<AgentExecutionPropsType, 'taskId' | 'agentId' | 'agentRole' | 'provider' | 'model' | 'metadata'>

export class AgentExecutionEntity extends BaseEntity<AgentExecutionPropsType> {
  private constructor(agentExecutionProps: AgentExecutionPropsType) {
    super(agentExecutionProps)
  }

  static start(startAgentExecutionProps: StartAgentExecutionPropsType): AgentExecutionEntity {
    const now = new Date()
    return new AgentExecutionEntity({
      ...startAgentExecutionProps,
      id: randomUUID(),
      status: AgentExecutionStatusEnum.RUNNING,
      startedAt: now,
      tokenUsage: { ...EMPTY_TOKEN_USAGE },
      estimatedCostUsd: 0,
      createdAt: now,
      updatedAt: now,
    })
  }

  static restore(agentExecutionProps: AgentExecutionPropsType): AgentExecutionEntity {
    return new AgentExecutionEntity({ ...agentExecutionProps })
  }

  get taskId(): string | undefined {
    return this.props.taskId
  }

  get agentId(): string {
    return this.props.agentId
  }

  get agentRole(): AgentRoleEnum {
    return this.props.agentRole
  }

  get provider(): AgentProviderEnum {
    return this.props.provider
  }

  get model(): string | undefined {
    return this.props.model
  }

  get sessionId(): string | undefined {
    return this.props.sessionId
  }

  get status(): AgentExecutionStatusEnum {
    return this.props.status
  }

  get durationMs(): number | undefined {
    return this.props.durationMs
  }

  get turns(): number | undefined {
    return this.props.turns
  }

  get tokenUsage(): AgentTokenUsageType {
    return { ...this.props.tokenUsage }
  }

  get totalTokens(): number {
    const { inputTokens, outputTokens, cacheReadInputTokens, cacheCreationInputTokens } = this.props.tokenUsage
    return inputTokens + outputTokens + cacheReadInputTokens + cacheCreationInputTokens
  }

  get estimatedCostUsd(): number {
    return this.props.estimatedCostUsd
  }

  get errorMessage(): string | undefined {
    return this.props.errorMessage
  }

  initializeSession(sessionId: string, model: string): void {
    this.validateRunning('initialize-agent-session')
    this.props.sessionId = sessionId
    this.props.model = model
    this.touch()
  }

  complete(agentExecutionMetrics: AgentExecutionMetricsType): void {
    this.validateRunning('complete-agent-execution')
    this.applyMetrics(agentExecutionMetrics)
    this.finish(AgentExecutionStatusEnum.COMPLETED)
  }

  /** Métricas são opcionais: falhas antes do resultado final (ex: processo encerrado) não as têm. */
  fail(errorMessage: string, agentExecutionMetrics?: AgentExecutionMetricsType): void {
    this.validateRunning('fail-agent-execution')
    if (agentExecutionMetrics) {
      this.applyMetrics(agentExecutionMetrics)
    } else {
      // Sem métricas o consumo é desconhecido, não zero.
      this.props.metadata = { ...this.props.metadata, costAvailable: false }
    }
    this.props.errorMessage = errorMessage.slice(0, MAX_ERROR_MESSAGE_LENGTH)
    this.finish(AgentExecutionStatusEnum.FAILED)
  }

  private applyMetrics(agentExecutionMetrics: AgentExecutionMetricsType): void {
    this.props.durationMs = agentExecutionMetrics.durationMs
    this.props.durationApiMs = agentExecutionMetrics.durationApiMs
    this.props.turns = agentExecutionMetrics.turns
    this.props.tokenUsage = { ...agentExecutionMetrics.tokenUsage }
    this.props.estimatedCostUsd = agentExecutionMetrics.estimatedCostUsd
    this.props.metadata = { ...this.props.metadata, ...agentExecutionMetrics.metadata }
  }

  private finish(status: AgentExecutionStatusEnum): void {
    const finishedAt = new Date()
    this.props.status = status
    this.props.finishedAt = finishedAt
    this.props.durationMs ??= finishedAt.getTime() - this.props.startedAt.getTime()
    this.touch()
  }

  private validateRunning(operation: string): void {
    if (this.props.status !== AgentExecutionStatusEnum.RUNNING) {
      throw new DomainException(operation, 'invalid status', `agent execution ${this.props.id} is ${this.props.status}`, ExceptionStatusEnum.CONFLICT)
    }
  }

  private touch(): void {
    this.props.updatedAt = new Date()
  }
}
