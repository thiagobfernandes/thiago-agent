import { ActivityController } from './presentation/http/activity.controller.js'
import { Module } from '@nestjs/common'
import { WhatsAppModule } from '../whatsapp/index.js'
import { FindStudioAgentRunsUseCase } from './application/use-cases/find-studio-agent-runs.use-case.js'
import { FindStudioAgentsUseCase } from './application/use-cases/find-studio-agents.use-case.js'
import { FindStudioConversationUseCase } from './application/use-cases/find-studio-conversation.use-case.js'
import { FindStudioInboxUseCase } from './application/use-cases/find-studio-inbox.use-case.js'
import { FindStudioOverviewUseCase } from './application/use-cases/find-studio-overview.use-case.js'
import { FindStudioProjectsUseCase } from './application/use-cases/find-studio-projects.use-case.js'
import { FindStudioTaskUseCase } from './application/use-cases/find-studio-task.use-case.js'
import { FindStudioTasksUseCase } from './application/use-cases/find-studio-tasks.use-case.js'
import { SendStudioCommandUseCase } from './application/use-cases/send-studio-command.use-case.js'
import { StudioOwnerChannelPort } from './domain/ports/studio-owner-channel.port.js'
import { StudioReadRepositoryPort } from './domain/ports/studio-read.repository.port.js'
import { StudioReadTypeormRepository } from './infrastructure/persistence/studio-read.typeorm.repository.js'
import { WhatsAppStudioOwnerChannelAdapter } from './infrastructure/whatsapp.studio-owner-channel.adapter.js'
import { StudioController } from './presentation/http/studio.controller.js'

@Module({
  imports: [WhatsAppModule],
  controllers: [StudioController, ActivityController],
  providers: [
    FindStudioOverviewUseCase,
    FindStudioProjectsUseCase,
    FindStudioTasksUseCase,
    FindStudioTaskUseCase,
    FindStudioInboxUseCase,
    FindStudioAgentRunsUseCase,
    FindStudioAgentsUseCase,
    FindStudioConversationUseCase,
    SendStudioCommandUseCase,
    { provide: StudioReadRepositoryPort, useClass: StudioReadTypeormRepository },
    { provide: StudioOwnerChannelPort, useClass: WhatsAppStudioOwnerChannelAdapter },
  ],
})
export class StudioModule {}
