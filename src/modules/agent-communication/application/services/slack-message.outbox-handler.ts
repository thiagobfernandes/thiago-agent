import { Injectable, OnModuleInit } from '@nestjs/common'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { OutboxHandlerOutcomeEnum, OutboxHandlerRegistry, OutboxMessageEntity } from '../../../../shared/outbox/index.js'
import { AgentConversationEntity } from '../../domain/entities/agent-conversation.entity.js'
import { AgentMessageEntity } from '../../domain/entities/agent-message.entity.js'
import { AgentChannelProviderEnum } from '../../domain/enums/agent-channel-provider.enum.js'
import { AgentChannelPort } from '../../domain/ports/agent-channel.port.js'
import { AgentConversationRepositoryPort } from '../../domain/ports/agent-conversation.repository.port.js'
import { AgentMessageRepositoryPort } from '../../domain/ports/agent-message.repository.port.js'
import { buildAgentMessageText } from './agent-message.formatter.js'

// Publica a mensagem na thread da demanda; a primeira mensagem abre a thread e o vínculo fica salvo.
@Injectable()
export class SlackMessageOutboxHandler implements OnModuleInit {
  constructor(
    private readonly outboxHandlerRegistry: OutboxHandlerRegistry,
    private readonly agentMessageRepository: AgentMessageRepositoryPort,
    private readonly agentConversationRepository: AgentConversationRepositoryPort,
    private readonly agentChannel: AgentChannelPort,
  ) {}

  onModuleInit(): void {
    this.outboxHandlerRegistry.register(AgentChannelProviderEnum.SLACK, (outboxMessageEntity) => this.publish(outboxMessageEntity))
  }

  private async publish(outboxMessageEntity: OutboxMessageEntity): Promise<OutboxHandlerOutcomeEnum> {
    if (!this.agentChannel.isEnabled()) return OutboxHandlerOutcomeEnum.SKIPPED
    const agentMessageEntity = await this.agentMessageRepository.findOneById(String(outboxMessageEntity.payload.agentMessageId))
    if (!agentMessageEntity.externalChannel) return OutboxHandlerOutcomeEnum.SKIPPED
    const agentConversationEntity = await this.findConversation(agentMessageEntity)
    if (agentConversationEntity && agentConversationEntity.channelId !== agentMessageEntity.externalChannel) throw new Error('Canal da thread divergente')
    const agentChannelPostResult = await this.agentChannel.postMessage({
      channel: agentConversationEntity?.channelId ?? agentMessageEntity.externalChannel,
      text: redactSecretText(buildAgentMessageText(agentMessageEntity)),
      threadTs: agentConversationEntity?.threadTs,
    })
    await this.openConversationWhenNeeded(agentMessageEntity, agentConversationEntity, agentChannelPostResult.channelId, agentChannelPostResult.ts)
    return OutboxHandlerOutcomeEnum.DONE
  }

  private async findConversation(agentMessageEntity: AgentMessageEntity): Promise<AgentConversationEntity | undefined> {
    if (!agentMessageEntity.threadKey) return undefined
    return this.agentConversationRepository.findOneByThreadKey(AgentChannelProviderEnum.SLACK, agentMessageEntity.threadKey)
  }

  private async openConversationWhenNeeded(
    agentMessageEntity: AgentMessageEntity,
    agentConversationEntity: AgentConversationEntity | undefined,
    channelId: string,
    threadTs: string,
  ): Promise<void> {
    if (agentConversationEntity || !agentMessageEntity.threadKey) return
    await this.agentConversationRepository.save(
      AgentConversationEntity.create({ provider: AgentChannelProviderEnum.SLACK, threadKey: agentMessageEntity.threadKey, channelId, threadTs }),
    )
  }
}
