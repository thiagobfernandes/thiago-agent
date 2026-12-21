import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { AgentMessageEntity } from '../../domain/entities/agent-message.entity.js'
import { AgentMessageTypeEnum } from '../../domain/enums/agent-message-type.enum.js'

@Entity('agent_messages')
@Index('idx_agent_messages_dedupe_key', ['dedupeKey'], { unique: true })
@Index('idx_agent_messages_correlation_id_created_at', ['correlationId', 'createdAt'])
@Index('idx_agent_messages_project_task_id', ['projectTaskId'])
export class AgentMessageOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'uuid', name: 'project_id', nullable: true })
  projectId: string | null

  @Column({ type: 'uuid', name: 'project_task_id', nullable: true })
  projectTaskId: string | null

  @Column({ type: 'text', name: 'task_code', nullable: true })
  taskCode: string | null

  @Column({ type: 'uuid', name: 'execution_id', nullable: true })
  executionId: string | null

  @Column({ type: 'text', name: 'correlation_id' })
  correlationId: string

  @Column({ type: 'text', name: 'causation_id', nullable: true })
  causationId: string | null

  @Column({ type: 'text', name: 'sender_agent_id' })
  senderAgentId: string

  @Column({ type: 'text', name: 'recipient_agent_id', nullable: true })
  recipientAgentId: string | null

  @Column({ type: 'enum', enum: AgentMessageTypeEnum, name: 'type' })
  type: AgentMessageTypeEnum

  @Column({ type: 'text', name: 'content' })
  content: string

  @Column({ type: 'text', name: 'internal_content', nullable: true })
  internalContent: string | null

  @Column({ type: 'boolean', name: 'requires_response', default: false })
  requiresResponse: boolean

  @Column({ type: 'text', name: 'dedupe_key' })
  dedupeKey: string

  @Column({ type: 'text', name: 'external_channel', nullable: true })
  externalChannel: string | null

  @Column({ type: 'text', name: 'thread_key', nullable: true })
  threadKey: string | null

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  static fromModel(agentMessageEntity: AgentMessageEntity): AgentMessageOrmEntity {
    const agentMessageProps = agentMessageEntity.toProps()
    const agentMessageOrmEntity = new AgentMessageOrmEntity()
    agentMessageOrmEntity.id = agentMessageProps.id
    agentMessageOrmEntity.projectId = agentMessageProps.projectId ?? null
    agentMessageOrmEntity.projectTaskId = agentMessageProps.projectTaskId ?? null
    agentMessageOrmEntity.taskCode = agentMessageProps.taskCode ?? null
    agentMessageOrmEntity.executionId = agentMessageProps.executionId ?? null
    agentMessageOrmEntity.correlationId = agentMessageProps.correlationId
    agentMessageOrmEntity.causationId = agentMessageProps.causationId ?? null
    agentMessageOrmEntity.senderAgentId = agentMessageProps.senderAgentId
    agentMessageOrmEntity.recipientAgentId = agentMessageProps.recipientAgentId ?? null
    agentMessageOrmEntity.type = agentMessageProps.type
    agentMessageOrmEntity.internalContent = agentMessageProps.internalContent ?? null
    agentMessageOrmEntity.content = agentMessageProps.content
    agentMessageOrmEntity.requiresResponse = agentMessageProps.requiresResponse
    agentMessageOrmEntity.dedupeKey = agentMessageProps.dedupeKey
    agentMessageOrmEntity.externalChannel = agentMessageProps.externalChannel ?? null
    agentMessageOrmEntity.threadKey = agentMessageProps.threadKey ?? null
    agentMessageOrmEntity.createdAt = agentMessageProps.createdAt
    return agentMessageOrmEntity
  }

  toModel(): AgentMessageEntity {
    return AgentMessageEntity.restore({
      id: this.id,
      projectId: this.projectId ?? undefined,
      projectTaskId: this.projectTaskId ?? undefined,
      taskCode: this.taskCode ?? undefined,
      executionId: this.executionId ?? undefined,
      correlationId: this.correlationId,
      causationId: this.causationId ?? undefined,
      senderAgentId: this.senderAgentId,
      recipientAgentId: this.recipientAgentId ?? undefined,
      type: this.type,
      content: this.content,
      internalContent: this.internalContent ?? undefined,
      requiresResponse: this.requiresResponse,
      dedupeKey: this.dedupeKey,
      externalChannel: this.externalChannel ?? undefined,
      threadKey: this.threadKey ?? undefined,
      createdAt: this.createdAt,
    })
  }
}
