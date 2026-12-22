import { ProjectManagementModule } from '../project-management/index.js'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AgentsModule } from '../agents/index.js'
import { TasksModule } from '../tasks/index.js'
import { ConversationHistoryService } from './application/services/conversation-history.service.js'
import { InboundEventService } from './application/services/inbound-event.service.js'
import { UserDirectiveService } from './application/services/user-directive.service.js'
import { ConfirmReplySentUseCase } from './application/use-cases/confirm-reply-sent.use-case.js'
import { HandleConversationMessageUseCase } from './application/use-cases/handle-conversation-message.use-case.js'
import { RecordAssistantMessageUseCase } from './application/use-cases/record-assistant-message.use-case.js'
import { ConversationRepositoryPort } from './domain/ports/conversation.repository.port.js'
import { ConversationMessageRepositoryPort } from './domain/ports/conversation-message.repository.port.js'
import { InboundEventRepositoryPort } from './domain/ports/inbound-event.repository.port.js'
import { UserDirectiveRepositoryPort } from './domain/ports/user-directive.repository.port.js'
import { ConversationOrmEntity } from './infrastructure/persistence/conversation.orm-entity.js'
import { ConversationTypeormRepository } from './infrastructure/persistence/conversation.typeorm.repository.js'
import { ConversationMessageOrmEntity } from './infrastructure/persistence/conversation-message.orm-entity.js'
import { ConversationMessageTypeormRepository } from './infrastructure/persistence/conversation-message.typeorm.repository.js'
import { InboundEventOrmEntity } from './infrastructure/persistence/inbound-event.orm-entity.js'
import { InboundEventTypeormRepository } from './infrastructure/persistence/inbound-event.typeorm.repository.js'
import { UserDirectiveOrmEntity } from './infrastructure/persistence/user-directive.orm-entity.js'
import { UserDirectiveTypeormRepository } from './infrastructure/persistence/user-directive.typeorm.repository.js'

const useCases = [HandleConversationMessageUseCase, RecordAssistantMessageUseCase, ConfirmReplySentUseCase]

@Module({
  imports: [
    ProjectManagementModule,
    TypeOrmModule.forFeature([ConversationOrmEntity, ConversationMessageOrmEntity, InboundEventOrmEntity, UserDirectiveOrmEntity]),
    AgentsModule,
    TasksModule,
  ],
  providers: [
    ...useCases,
    ConversationHistoryService,
    InboundEventService,
    UserDirectiveService,
    { provide: ConversationRepositoryPort, useClass: ConversationTypeormRepository },
    { provide: ConversationMessageRepositoryPort, useClass: ConversationMessageTypeormRepository },
    { provide: InboundEventRepositoryPort, useClass: InboundEventTypeormRepository },
    { provide: UserDirectiveRepositoryPort, useClass: UserDirectiveTypeormRepository },
  ],
  exports: [...useCases],
})
export class ConversationsModule {}
