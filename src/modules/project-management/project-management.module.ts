import { SystemModule } from '../system/index.js'
import { ProjectResolver } from './application/services/project-resolver.service.js'
import { McpGateway } from './application/services/mcp-gateway.service.js'
import { RepositoryHostToolsService } from './application/services/repository-host-tools.service.js'
import { RepositoryHostPort } from './domain/ports/repository-host.port.js'
import { RepositoryHostHttpAdapter } from './infrastructure/repository-host/repository-host.http.adapter.js'
import { ProjectCatalogPort } from './domain/ports/project-catalog.port.js'
import { LocalProjectCatalog } from './infrastructure/local-project-catalog.js'
import { AgentsModule } from '../agents/index.js'
import { TasksModule } from '../tasks/index.js'
import { AgentCommunicationModule } from '../agent-communication/index.js'
import { ProjectTaskTrackerService } from './application/services/project-task-tracker.service.js'
import { AtlasService } from './application/services/atlas.service.js'
import { ProjectExecutionService } from './application/services/project-execution.service.js'
import { TbfernandesAdapter } from './infrastructure/tbfernandes.adapter.js'
import { StrategicTrackerPort } from './domain/ports/strategic-tracker.port.js'
import { TbfernandesTaskOutboxHandler } from './application/services/tbfernandes-task.outbox-handler.js'
import { TrelloWebhookController } from './presentation/trello-webhook.controller.js'
import { TrelloEventService } from './application/services/trello-event.service.js'
import { IntegrationEventOrmEntity } from './infrastructure/persistence/integration-event.orm-entity.js'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { OutboxModule } from '../../shared/outbox/index.js'
import { ProjectRepositoryPort } from './domain/ports/project.repository.port.js'
import { ProjectTaskRepositoryPort } from './domain/ports/project-task.repository.port.js'
import { PlanRevisionRepositoryPort } from './domain/ports/plan-revision.repository.port.js'
import { PlanRevisionOrmEntity } from './infrastructure/persistence/plan-revision.orm-entity.js'
import { PlanRevisionTypeormRepository } from './infrastructure/persistence/plan-revision.typeorm.repository.js'
import { HumanDecisionService } from './application/services/human-decision.service.js'
import { UnsentQuestionResendService } from './application/services/unsent-question-resend.service.js'
import { HumanDecisionRepositoryPort } from './domain/ports/human-decision.repository.port.js'
import { HumanDecisionOrmEntity } from './infrastructure/persistence/human-decision.orm-entity.js'
import { HumanDecisionTypeormRepository } from './infrastructure/persistence/human-decision.typeorm.repository.js'
import { RoadmapDocumentPort } from './domain/ports/roadmap-document.port.js'
import { RoadmapDocumentFsAdapter } from './infrastructure/roadmap/roadmap-document.fs.adapter.js'
import { TaskActivityRepositoryPort } from './domain/ports/task-activity.repository.port.js'
import { TrelloCardOutboxHandler } from './application/services/trello-card.outbox-handler.js'
import { ProjectCounterOrmEntity, ProjectOrmEntity } from './infrastructure/persistence/project.orm-entity.js'
import { ProjectTaskOrmEntity } from './infrastructure/persistence/project-task.orm-entity.js'
import { TaskActivityOrmEntity } from './infrastructure/persistence/task-activity.orm-entity.js'
import { ProjectTypeormRepository } from './infrastructure/persistence/project.typeorm.repository.js'
import { ProjectTaskTypeormRepository } from './infrastructure/persistence/project-task.typeorm.repository.js'
import { TaskActivityTypeormRepository } from './infrastructure/persistence/task-activity.typeorm.repository.js'
import { ProjectBoardPort } from './domain/ports/project-board.port.js'
import { TrelloBoardAdapter } from './infrastructure/trello/trello-board.adapter.js'

@Module({
  controllers: [TrelloWebhookController],
  imports: [
    AgentsModule,
    SystemModule,
    TasksModule,
    AgentCommunicationModule,
    TypeOrmModule.forFeature([
      IntegrationEventOrmEntity,
      ProjectCounterOrmEntity,
      ProjectOrmEntity,
      ProjectTaskOrmEntity,
      TaskActivityOrmEntity,
      PlanRevisionOrmEntity,
      HumanDecisionOrmEntity,
    ]),
    OutboxModule,
  ],
  providers: [
    TrelloBoardAdapter,
    McpGateway,
    RepositoryHostToolsService,
    { provide: RepositoryHostPort, useClass: RepositoryHostHttpAdapter },
    ProjectResolver,
    { provide: ProjectCatalogPort, useClass: LocalProjectCatalog },
    AtlasService,
    ProjectExecutionService,
    HumanDecisionService,
    UnsentQuestionResendService,
    ProjectTaskTrackerService,
    TrelloEventService,
    TbfernandesTaskOutboxHandler,
    { provide: StrategicTrackerPort, useClass: TbfernandesAdapter },
    TrelloCardOutboxHandler,
    ProjectTypeormRepository,
    ProjectTaskTypeormRepository,
    TaskActivityTypeormRepository,
    { provide: ProjectBoardPort, useExisting: TrelloBoardAdapter },
    { provide: ProjectRepositoryPort, useExisting: ProjectTypeormRepository },
    { provide: ProjectTaskRepositoryPort, useExisting: ProjectTaskTypeormRepository },
    { provide: PlanRevisionRepositoryPort, useClass: PlanRevisionTypeormRepository },
    { provide: HumanDecisionRepositoryPort, useClass: HumanDecisionTypeormRepository },
    { provide: TaskActivityRepositoryPort, useExisting: TaskActivityTypeormRepository },
    { provide: RoadmapDocumentPort, useClass: RoadmapDocumentFsAdapter },
  ],
  exports: [
    AtlasService,
    HumanDecisionService,
    UnsentQuestionResendService,
    ProjectExecutionService,
    ProjectBoardPort,
    ProjectRepositoryPort,
    ProjectTaskRepositoryPort,
    TaskActivityRepositoryPort,
  ],
})
export class ProjectManagementModule {}
