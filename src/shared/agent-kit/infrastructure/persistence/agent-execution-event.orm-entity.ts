import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm'
import { AgentExecutionEventTypeEnum } from '../../domain/agent-execution-event-type.enum.js'
import { AgentExecutionEventEntity } from '../../domain/agent-execution-event.entity.js'
import { AgentExecutionOrmEntity } from './agent-execution.orm-entity.js'

@Entity('agent_execution_events')
@Index('idx_agent_execution_events_execution_id_created_at', ['executionId', 'createdAt'])
export class AgentExecutionEventOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'uuid', name: 'execution_id' })
  executionId: string

  @Column({ type: 'enum', enum: AgentExecutionEventTypeEnum, name: 'event_type' })
  eventType: AgentExecutionEventTypeEnum

  @Column({ type: 'text', name: 'message' })
  message: string

  @Column({ type: 'jsonb', name: 'metadata', default: {} })
  metadata: Record<string, unknown>

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @ManyToOne(() => AgentExecutionOrmEntity, (agentExecution) => agentExecution.events, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'execution_id', referencedColumnName: 'id' })
  execution: AgentExecutionOrmEntity

  static fromModel(agentExecutionEventEntity: AgentExecutionEventEntity): AgentExecutionEventOrmEntity {
    const agentExecutionEventProps = agentExecutionEventEntity.toProps()
    const agentExecutionEventOrmEntity = new AgentExecutionEventOrmEntity()
    agentExecutionEventOrmEntity.id = agentExecutionEventProps.id
    agentExecutionEventOrmEntity.executionId = agentExecutionEventProps.executionId
    agentExecutionEventOrmEntity.eventType = agentExecutionEventProps.eventType
    agentExecutionEventOrmEntity.message = agentExecutionEventProps.message
    agentExecutionEventOrmEntity.metadata = agentExecutionEventProps.metadata
    agentExecutionEventOrmEntity.createdAt = agentExecutionEventProps.createdAt
    return agentExecutionEventOrmEntity
  }

  toModel(): AgentExecutionEventEntity {
    return AgentExecutionEventEntity.restore({
      id: this.id,
      executionId: this.executionId,
      eventType: this.eventType,
      message: this.message,
      metadata: this.metadata,
      createdAt: this.createdAt,
    })
  }
}
