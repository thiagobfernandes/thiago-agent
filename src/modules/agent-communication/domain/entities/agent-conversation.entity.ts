import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { AgentChannelProviderEnum } from '../enums/agent-channel-provider.enum.js'

export type AgentConversationPropsType = {
  id: string
  provider: AgentChannelProviderEnum
  threadKey: string
  channelId: string
  threadTs: string
  createdAt: Date
}

// Uma thread por demanda: tarefa, cartão e discussão ficam ligados pelo threadKey (id da demanda).
export class AgentConversationEntity extends BaseEntity<AgentConversationPropsType> {
  private constructor(agentConversationProps: AgentConversationPropsType) {
    super(agentConversationProps)
  }

  static create(createAgentConversationProps: Omit<AgentConversationPropsType, 'id' | 'createdAt'>): AgentConversationEntity {
    return new AgentConversationEntity({ ...createAgentConversationProps, id: randomUUID(), createdAt: new Date() })
  }

  static restore(agentConversationProps: AgentConversationPropsType): AgentConversationEntity {
    return new AgentConversationEntity({ ...agentConversationProps })
  }

  get provider(): AgentChannelProviderEnum {
    return this.props.provider
  }

  get threadKey(): string {
    return this.props.threadKey
  }

  get channelId(): string {
    return this.props.channelId
  }

  get threadTs(): string {
    return this.props.threadTs
  }
}
