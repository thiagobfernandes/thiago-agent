import { AgentConversationEntity } from '../entities/agent-conversation.entity.js'
import { AgentChannelProviderEnum } from '../enums/agent-channel-provider.enum.js'

export abstract class AgentConversationRepositoryPort {
  abstract findOneByThreadKey(provider: AgentChannelProviderEnum, threadKey: string): Promise<AgentConversationEntity | undefined>
  abstract save(agentConversationEntity: AgentConversationEntity): Promise<void>
}
