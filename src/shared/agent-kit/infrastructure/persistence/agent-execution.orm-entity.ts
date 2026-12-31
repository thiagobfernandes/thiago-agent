import { Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryColumn, UpdateDateColumn } from 'typeorm'
import { NumericColumnTransformer } from '../../../infrastructure/database/numeric-column.transformer.js'
import { AgentExecutionStatusEnum } from '../../domain/agent-execution-status.enum.js'
import { AgentExecutionEntity } from '../../domain/agent-execution.entity.js'
import { AgentProviderEnum } from '../../domain/agent-provider.enum.js'
import { AgentRoleEnum } from '../../domain/agent-role.enum.js'
import { AgentExecutionEventOrmEntity } from './agent-execution-event.orm-entity.js'

// Criados por scripts/studio-*.sql; synchronize: false impede o TypeORM de apagá-los na subida.
@Index('studio_recent_runs', { synchronize: false })
@Entity('agent_executions')
@Index('idx_agent_executions_task_id', ['taskId'])
@Index('idx_agent_executions_session_id', ['sessionId'])
@Index('idx_agent_executions_agent_id_started_at', ['agentId', 'startedAt'])
@Index('idx_agent_executions_started_at', ['startedAt'])
export class AgentExecutionOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'uuid', name: 'task_id', nullable: true })
  taskId: string | null

  @Column({ type: 'text', name: 'agent_id' })
  agentId: string

  @Column({ type: 'enum', enum: AgentRoleEnum, name: 'agent_role' })
  agentRole: AgentRoleEnum

  @Column({ type: 'enum', enum: AgentProviderEnum, name: 'provider' })
  provider: AgentProviderEnum

  @Column({ type: 'text', name: 'model', nullable: true })
  model: string | null

  @Column({ type: 'text', name: 'session_id', nullable: true })
  sessionId: string | null

  @Column({ type: 'enum', enum: AgentExecutionStatusEnum, name: 'status' })
  status: AgentExecutionStatusEnum

  @Column({ type: 'timestamptz', name: 'started_at' })
  startedAt: Date

  @Column({ type: 'timestamptz', name: 'finished_at', nullable: true })
  finishedAt: Date | null

  @Column({ type: 'integer', name: 'duration_ms', nullable: true })
  durationMs: number | null

  @Column({ type: 'integer', name: 'duration_api_ms', nullable: true })
  durationApiMs: number | null

  @Column({ type: 'integer', name: 'turns', nullable: true })
  turns: number | null

  @Column({ type: 'integer', name: 'input_tokens', default: 0 })
  inputTokens: number

  @Column({ type: 'integer', name: 'output_tokens', default: 0 })
  outputTokens: number

  @Column({ type: 'integer', name: 'cache_read_input_tokens', default: 0 })
  cacheReadInputTokens: number

  @Column({ type: 'integer', name: 'cache_creation_input_tokens', default: 0 })
  cacheCreationInputTokens: number

  @Column({ type: 'integer', name: 'total_tokens', default: 0 })
  totalTokens: number

  @Column({ type: 'numeric', name: 'estimated_cost_usd', precision: 12, scale: 6, default: 0, transformer: NumericColumnTransformer })
  estimatedCostUsd: number

  // Fora do modelo de domínio de propósito: salvar a execução não apaga o último sinal, que é gravado à parte.
  @Column({ type: 'timestamptz', name: 'last_heartbeat_at', nullable: true })
  lastHeartbeatAt: Date | null

  @Column({ type: 'timestamptz', name: 'last_progress_at', nullable: true })
  lastProgressAt: Date | null

  @Column({ type: 'text', name: 'error_message', nullable: true })
  errorMessage: string | null

  @Column({ type: 'jsonb', name: 'metadata', default: {} })
  metadata: Record<string, unknown>

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date

  @OneToMany(() => AgentExecutionEventOrmEntity, (agentExecutionEvent) => agentExecutionEvent.execution)
  events: AgentExecutionEventOrmEntity[]

  static fromModel(agentExecutionEntity: AgentExecutionEntity): AgentExecutionOrmEntity {
    const agentExecutionProps = agentExecutionEntity.toProps()
    const agentExecutionOrmEntity = new AgentExecutionOrmEntity()
    agentExecutionOrmEntity.id = agentExecutionProps.id
    agentExecutionOrmEntity.taskId = agentExecutionProps.taskId ?? null
    agentExecutionOrmEntity.agentId = agentExecutionProps.agentId
    agentExecutionOrmEntity.agentRole = agentExecutionProps.agentRole
    agentExecutionOrmEntity.provider = agentExecutionProps.provider
    agentExecutionOrmEntity.model = agentExecutionProps.model ?? null
    agentExecutionOrmEntity.sessionId = agentExecutionProps.sessionId ?? null
    agentExecutionOrmEntity.status = agentExecutionProps.status
    agentExecutionOrmEntity.startedAt = agentExecutionProps.startedAt
    agentExecutionOrmEntity.finishedAt = agentExecutionProps.finishedAt ?? null
    agentExecutionOrmEntity.durationMs = agentExecutionProps.durationMs ?? null
    agentExecutionOrmEntity.durationApiMs = agentExecutionProps.durationApiMs ?? null
    agentExecutionOrmEntity.turns = agentExecutionProps.turns ?? null
    agentExecutionOrmEntity.inputTokens = agentExecutionProps.tokenUsage.inputTokens
    agentExecutionOrmEntity.outputTokens = agentExecutionProps.tokenUsage.outputTokens
    agentExecutionOrmEntity.cacheReadInputTokens = agentExecutionProps.tokenUsage.cacheReadInputTokens
    agentExecutionOrmEntity.cacheCreationInputTokens = agentExecutionProps.tokenUsage.cacheCreationInputTokens
    agentExecutionOrmEntity.totalTokens = agentExecutionEntity.totalTokens
    agentExecutionOrmEntity.estimatedCostUsd = agentExecutionProps.estimatedCostUsd
    agentExecutionOrmEntity.errorMessage = agentExecutionProps.errorMessage ?? null
    agentExecutionOrmEntity.metadata = agentExecutionProps.metadata
    agentExecutionOrmEntity.createdAt = agentExecutionProps.createdAt
    agentExecutionOrmEntity.updatedAt = agentExecutionProps.updatedAt
    return agentExecutionOrmEntity
  }

  toModel(): AgentExecutionEntity {
    return AgentExecutionEntity.restore({
      id: this.id,
      taskId: this.taskId ?? undefined,
      agentId: this.agentId,
      agentRole: this.agentRole,
      provider: this.provider,
      model: this.model ?? undefined,
      sessionId: this.sessionId ?? undefined,
      status: this.status,
      startedAt: this.startedAt,
      finishedAt: this.finishedAt ?? undefined,
      durationMs: this.durationMs ?? undefined,
      durationApiMs: this.durationApiMs ?? undefined,
      turns: this.turns ?? undefined,
      tokenUsage: {
        inputTokens: this.inputTokens,
        outputTokens: this.outputTokens,
        cacheReadInputTokens: this.cacheReadInputTokens,
        cacheCreationInputTokens: this.cacheCreationInputTokens,
      },
      estimatedCostUsd: this.estimatedCostUsd,
      errorMessage: this.errorMessage ?? undefined,
      metadata: this.metadata,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    })
  }
}
