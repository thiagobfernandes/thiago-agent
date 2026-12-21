import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { AgentMessageTypeEnum } from '../enums/agent-message-type.enum.js'

export type AgentMessagePropsType = {
  id: string
  projectId?: string
  projectTaskId?: string
  taskCode?: string
  executionId?: string
  correlationId: string
  causationId?: string
  senderAgentId: string
  recipientAgentId?: string
  type: AgentMessageTypeEnum
  content: string
  internalContent?: string
  requiresResponse: boolean
  dedupeKey: string
  externalChannel?: string
  threadKey?: string
  createdAt: Date
}

export type CreateAgentMessagePropsType = Omit<AgentMessagePropsType, 'id' | 'createdAt'>

const MAX_CONTENT_LENGTH = 3_000

export class AgentMessageEntity extends BaseEntity<AgentMessagePropsType> {
  private constructor(agentMessageProps: AgentMessagePropsType) {
    super(agentMessageProps)
  }

  static create(createAgentMessageProps: CreateAgentMessagePropsType): AgentMessageEntity {
    return new AgentMessageEntity({
      ...createAgentMessageProps,
      content: createAgentMessageProps.content.trim().slice(0, MAX_CONTENT_LENGTH),
      id: randomUUID(),
      createdAt: new Date(),
    })
  }

  static restore(agentMessageProps: AgentMessagePropsType): AgentMessageEntity {
    return new AgentMessageEntity({ ...agentMessageProps })
  }

  get projectId(): string | undefined {
    return this.props.projectId
  }

  get projectTaskId(): string | undefined {
    return this.props.projectTaskId
  }

  get taskCode(): string | undefined {
    return this.props.taskCode
  }

  get correlationId(): string {
    return this.props.correlationId
  }

  get senderAgentId(): string {
    return this.props.senderAgentId
  }

  get recipientAgentId(): string | undefined {
    return this.props.recipientAgentId
  }

  get type(): AgentMessageTypeEnum {
    return this.props.type
  }

  get content(): string {
    return this.props.content
  }

  get requiresResponse(): boolean {
    return this.props.requiresResponse
  }

  get dedupeKey(): string {
    return this.props.dedupeKey
  }

  get externalChannel(): string | undefined {
    return this.props.externalChannel
  }

  get threadKey(): string | undefined {
    return this.props.threadKey
  }
}
