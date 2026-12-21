import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { OutboxModule } from '../../shared/outbox/index.js'
import { AgentMentionSubscriptionService } from './application/services/agent-mention-subscription.service.js'
import { SlackMessageOutboxHandler } from './application/services/slack-message.outbox-handler.js'
import { ProvisionAgentChannelsUseCase } from './application/use-cases/provision-agent-channels.use-case.js'
import { SendAgentMessageUseCase } from './application/use-cases/send-agent-message.use-case.js'
import { AgentChannelPort } from './domain/ports/agent-channel.port.js'
import { AgentCommunicationPort } from './domain/ports/agent-communication.port.js'
import { AgentConversationRepositoryPort } from './domain/ports/agent-conversation.repository.port.js'
import { AgentMessageRepositoryPort } from './domain/ports/agent-message.repository.port.js'
import { InternalCommunicationAdapter } from './infrastructure/internal/internal-communication.adapter.js'
import { AgentConversationOrmEntity } from './infrastructure/persistence/agent-conversation.orm-entity.js'
import { AgentConversationTypeormRepository } from './infrastructure/persistence/agent-conversation.typeorm.repository.js'
import { AgentMessageOrmEntity } from './infrastructure/persistence/agent-message.orm-entity.js'
import { AgentMessageTypeormRepository } from './infrastructure/persistence/agent-message.typeorm.repository.js'
import { SlackChannelAdapter } from './infrastructure/slack/slack-channel.adapter.js'
import { SlackSocketModeClient } from './infrastructure/slack/slack-socket-mode.client.js'
import { SlackWebApiClient } from './infrastructure/slack/slack-web-api.client.js'

const useCases = [SendAgentMessageUseCase, ProvisionAgentChannelsUseCase]

@Module({
  imports: [TypeOrmModule.forFeature([AgentMessageOrmEntity, AgentConversationOrmEntity]), OutboxModule],
  providers: [
    ...useCases,
    AgentMentionSubscriptionService,
    SlackMessageOutboxHandler,
    SlackWebApiClient,
    SlackSocketModeClient,
    InternalCommunicationAdapter,
    { provide: AgentCommunicationPort, useExisting: InternalCommunicationAdapter },
    { provide: AgentChannelPort, useClass: SlackChannelAdapter },
    { provide: AgentMessageRepositoryPort, useClass: AgentMessageTypeormRepository },
    { provide: AgentConversationRepositoryPort, useClass: AgentConversationTypeormRepository },
  ],
  exports: [...useCases, AgentMentionSubscriptionService, AgentChannelPort, AgentMessageRepositoryPort],
})
export class AgentCommunicationModule {}
