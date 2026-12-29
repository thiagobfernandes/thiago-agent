import { ProjectManagementModule } from '../project-management/index.js'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AgentsModule } from '../agents/index.js'
import { ArgosModule } from '../argos/index.js'
import { ExecutionHealthModule } from '../execution-health/index.js'
import { MachineModule } from '../machine/index.js'
import { TasksModule } from '../tasks/index.js'
import { ConversationHistoryService } from './application/services/conversation-history.service.js'
import { InboundEventService } from './application/services/inbound-event.service.js'
import { UserDirectiveService } from './application/services/user-directive.service.js'
import { ConversationSummaryService } from './application/services/conversation-summary.service.js'
import { TechnicalDebateService } from './application/services/technical-debate.service.js'
import { ProjectMemoryService } from './application/services/project-memory.service.js'
import { OperationalQueryService } from './application/services/operational-query.service.js'
import { ReplyReviewService } from './application/services/reply-review.service.js'
import { MemoryControlService } from './application/services/memory-control.service.js'
import { ConfirmReplySentUseCase } from './application/use-cases/confirm-reply-sent.use-case.js'
import { HandleConversationMessageUseCase } from './application/use-cases/handle-conversation-message.use-case.js'
import { RecordAssistantMessageUseCase } from './application/use-cases/record-assistant-message.use-case.js'
import { ConversationRepositoryPort } from './domain/ports/conversation.repository.port.js'
import { ConversationMessageRepositoryPort } from './domain/ports/conversation-message.repository.port.js'
import { InboundEventRepositoryPort } from './domain/ports/inbound-event.repository.port.js'
import { UserDirectiveRepositoryPort } from './domain/ports/user-directive.repository.port.js'
import { ConversationSummaryRepositoryPort } from './domain/ports/conversation-summary.repository.port.js'
import { MemoryFactRepositoryPort } from './domain/ports/memory-fact.repository.port.js'
import { MemoryTombstoneRepositoryPort } from './domain/ports/memory-tombstone.repository.port.js'
import { ConversationOrmEntity } from './infrastructure/persistence/conversation.orm-entity.js'
import { ConversationTypeormRepository } from './infrastructure/persistence/conversation.typeorm.repository.js'
import { ConversationMessageOrmEntity } from './infrastructure/persistence/conversation-message.orm-entity.js'
import { ConversationMessageTypeormRepository } from './infrastructure/persistence/conversation-message.typeorm.repository.js'
import { InboundEventOrmEntity } from './infrastructure/persistence/inbound-event.orm-entity.js'
import { InboundEventTypeormRepository } from './infrastructure/persistence/inbound-event.typeorm.repository.js'
import { UserDirectiveOrmEntity } from './infrastructure/persistence/user-directive.orm-entity.js'
import { UserDirectiveTypeormRepository } from './infrastructure/persistence/user-directive.typeorm.repository.js'
import { ConversationSummaryOrmEntity } from './infrastructure/persistence/conversation-summary.orm-entity.js'
import { ConversationSummaryTypeormRepository } from './infrastructure/persistence/conversation-summary.typeorm.repository.js'
import { MemoryFactOrmEntity } from './infrastructure/persistence/memory-fact.orm-entity.js'
import { MemoryFactTypeormRepository } from './infrastructure/persistence/memory-fact.typeorm.repository.js'
import { MemoryTombstoneOrmEntity } from './infrastructure/persistence/memory-tombstone.orm-entity.js'
import { MemoryTombstoneTypeormRepository } from './infrastructure/persistence/memory-tombstone.typeorm.repository.js'

const useCases = [HandleConversationMessageUseCase, RecordAssistantMessageUseCase, ConfirmReplySentUseCase]

@Module({
  imports: [
    ProjectManagementModule,
    TypeOrmModule.forFeature([
      ConversationOrmEntity,
      ConversationMessageOrmEntity,
      InboundEventOrmEntity,
      UserDirectiveOrmEntity,
      MemoryFactOrmEntity,
      ConversationSummaryOrmEntity,
      MemoryTombstoneOrmEntity,
    ]),
    AgentsModule,
    TasksModule,
    ExecutionHealthModule,
    ArgosModule,
    MachineModule,
  ],
  providers: [
    ...useCases,
    ConversationHistoryService,
    InboundEventService,
    UserDirectiveService,
    ProjectMemoryService,
    ConversationSummaryService,
    TechnicalDebateService,
    MemoryControlService,
    OperationalQueryService,
    ReplyReviewService,
    { provide: ConversationRepositoryPort, useClass: ConversationTypeormRepository },
    { provide: ConversationMessageRepositoryPort, useClass: ConversationMessageTypeormRepository },
    { provide: InboundEventRepositoryPort, useClass: InboundEventTypeormRepository },
    { provide: UserDirectiveRepositoryPort, useClass: UserDirectiveTypeormRepository },
    { provide: MemoryFactRepositoryPort, useClass: MemoryFactTypeormRepository },
    { provide: ConversationSummaryRepositoryPort, useClass: ConversationSummaryTypeormRepository },
    { provide: MemoryTombstoneRepositoryPort, useClass: MemoryTombstoneTypeormRepository },
  ],
  exports: [...useCases],
})
export class ConversationsModule {}
