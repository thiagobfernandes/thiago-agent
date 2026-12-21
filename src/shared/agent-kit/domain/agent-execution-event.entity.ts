import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../domain/entities/base.entity.js'
import { AgentExecutionEventTypeEnum } from './agent-execution-event-type.enum.js'

export type AgentExecutionEventPropsType = {
  id: string
  executionId: string
  eventType: AgentExecutionEventTypeEnum
  message: string
  metadata: Record<string, unknown>
  createdAt: Date
}

export type CreateAgentExecutionEventPropsType = Pick<AgentExecutionEventPropsType, 'executionId' | 'eventType' | 'message' | 'metadata'>

export class AgentExecutionEventEntity extends BaseEntity<AgentExecutionEventPropsType> {
  private constructor(agentExecutionEventProps: AgentExecutionEventPropsType) {
    super(agentExecutionEventProps)
  }

  static create(createAgentExecutionEventProps: CreateAgentExecutionEventPropsType): AgentExecutionEventEntity {
    return new AgentExecutionEventEntity({ ...createAgentExecutionEventProps, id: randomUUID(), createdAt: new Date() })
  }

  static restore(agentExecutionEventProps: AgentExecutionEventPropsType): AgentExecutionEventEntity {
    return new AgentExecutionEventEntity({ ...agentExecutionEventProps })
  }

  get executionId(): string {
    return this.props.executionId
  }

  get eventType(): AgentExecutionEventTypeEnum {
    return this.props.eventType
  }
}
