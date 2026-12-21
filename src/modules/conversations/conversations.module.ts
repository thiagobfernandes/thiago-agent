import { ProjectManagementModule } from '../project-management/index.js'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AgentsModule } from '../agents/index.js'
import { TasksModule } from '../tasks/index.js'
import { ConversationHistoryService } from './application/services/conversation-history.service.js'
import { HandleConversationMessageUseCase } from './application/use-cases/handle-conversation-message.use-case.js'
import { RecordAssistantMessageUseCase } from './application/use-cases/record-assistant-message.use-case.js'
import { ConversationRepositoryPort } from './domain/ports/conversation.repository.port.js'
import { ConversationMessageRepositoryPort } from './domain/ports/conversation-message.repository.port.js'
import { ConversationOrmEntity } from './infrastructure/persistence/conversation.orm-entity.js'
import { ConversationTypeormRepository } from './infrastructure/persistence/conversation.typeorm.repository.js'
import { ConversationMessageOrmEntity } from './infrastructure/persistence/conversation-message.orm-entity.js'
import { ConversationMessageTypeormRepository } from './infrastructure/persistence/conversation-message.typeorm.repository.js'

const useCases = [HandleConversationMessageUseCase, RecordAssistantMessageUseCase]

@Module({
  imports: [ProjectManagementModule, TypeOrmModule.forFeature([ConversationOrmEntity, ConversationMessageOrmEntity]), AgentsModule, TasksModule],
  providers: [
    ...useCases,
    ConversationHistoryService,
    { provide: ConversationRepositoryPort, useClass: ConversationTypeormRepository },
    { provide: ConversationMessageRepositoryPort, useClass: ConversationMessageTypeormRepository },
  ],
  exports: [...useCases],
})
export class ConversationsModule {}
