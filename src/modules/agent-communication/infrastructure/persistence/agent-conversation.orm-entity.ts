import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { AgentConversationEntity } from '../../domain/entities/agent-conversation.entity.js'
import { AgentChannelProviderEnum } from '../../domain/enums/agent-channel-provider.enum.js'

@Entity('agent_conversations')
@Index('idx_agent_conversations_provider_thread_key', ['provider', 'threadKey'], { unique: true })
export class AgentConversationOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'enum', enum: AgentChannelProviderEnum, name: 'provider' })
  provider: AgentChannelProviderEnum

  @Column({ type: 'text', name: 'thread_key' })
  threadKey: string

  @Column({ type: 'text', name: 'channel_id' })
  channelId: string

  @Column({ type: 'text', name: 'thread_ts' })
  threadTs: string

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  static fromModel(agentConversationEntity: AgentConversationEntity): AgentConversationOrmEntity {
    const agentConversationProps = agentConversationEntity.toProps()
    const agentConversationOrmEntity = new AgentConversationOrmEntity()
    agentConversationOrmEntity.id = agentConversationProps.id
    agentConversationOrmEntity.provider = agentConversationProps.provider
    agentConversationOrmEntity.threadKey = agentConversationProps.threadKey
    agentConversationOrmEntity.channelId = agentConversationProps.channelId
    agentConversationOrmEntity.threadTs = agentConversationProps.threadTs
    agentConversationOrmEntity.createdAt = agentConversationProps.createdAt
    return agentConversationOrmEntity
  }

  toModel(): AgentConversationEntity {
    return AgentConversationEntity.restore({
      id: this.id,
      provider: this.provider,
      threadKey: this.threadKey,
      channelId: this.channelId,
      threadTs: this.threadTs,
      createdAt: this.createdAt,
    })
  }
}
