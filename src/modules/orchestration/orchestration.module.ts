import { TypeOrmModule } from '@nestjs/typeorm'
import { WorkflowStepOrmEntity } from './infrastructure/workflow-step.orm-entity.js'
import { TaskFailureOrmEntity } from './infrastructure/task-failure.orm-entity.js'
import { TaskFailureLogService } from './application/services/task-failure-log.service.js'
import { WorkflowJournal } from './application/workflows/workflow-journal.js'
import { OutboxModule } from '../../shared/outbox/index.js'
import { ProjectManagementModule } from '../project-management/index.js'
import { AgentCommunicationModule } from '../agent-communication/index.js'
import { BullModule } from '@nestjs/bullmq'
import { ProjectReportProcessor, REPORT_QUEUE } from './infrastructure/queue/project-report.processor.js'
import { Module } from '@nestjs/common'
import { ArgosModule } from '../argos/index.js'
import { AgentsModule } from '../agents/index.js'
import { ConversationsModule } from '../conversations/index.js'
import { MachineModule } from '../machine/index.js'
import { TasksModule } from '../tasks/index.js'
import { WhatsAppModule } from '../whatsapp/index.js'
import { ExecuteTaskUseCase } from './application/use-cases/execute-task.use-case.js'
import { TaskExecutionWorkflow } from './application/workflows/task-execution.workflow.js'
import { WorkspaceSnapshotPort } from './domain/ports/workspace-snapshot.port.js'
import { TaskWorkspacePort } from './domain/ports/task-workspace.port.js'
import { TaskContextPort } from './domain/ports/task-context.port.js'
import { GitWorktreeTaskWorkspaceAdapter } from './infrastructure/workspace/git-worktree.task-workspace.adapter.js'
import { WorkspaceSnapshotFsAdapter } from './infrastructure/workspace/workspace-snapshot.fs.adapter.js'
import { TaskContextFilesystemAdapter } from './infrastructure/workspace/task-context.filesystem.adapter.js'
import { TaskNotifierPort } from './domain/ports/task-notifier.port.js'
import { ChannelTaskNotifierAdapter } from './infrastructure/notification/channel-task-notifier.adapter.js'
import { TaskExecutionProcessor } from './infrastructure/queue/task-execution.processor.js'

@Module({
  imports: [
    TypeOrmModule.forFeature([WorkflowStepOrmEntity, TaskFailureOrmEntity]),
    BullModule.registerQueue({ name: REPORT_QUEUE }),
    OutboxModule,
    AgentCommunicationModule,
    ProjectManagementModule,
    AgentsModule,
    ArgosModule,
    ConversationsModule,
    MachineModule,
    TasksModule,
    WhatsAppModule,
  ],
  providers: [
    ProjectReportProcessor,
    WorkflowJournal,
    TaskFailureLogService,
    TaskExecutionWorkflow,
    ExecuteTaskUseCase,
    TaskExecutionProcessor,
    { provide: TaskNotifierPort, useClass: ChannelTaskNotifierAdapter },
    { provide: WorkspaceSnapshotPort, useClass: WorkspaceSnapshotFsAdapter },
    { provide: TaskWorkspacePort, useClass: GitWorktreeTaskWorkspaceAdapter },
    { provide: TaskContextPort, useClass: TaskContextFilesystemAdapter },
  ],
  exports: [ExecuteTaskUseCase],
})
export class OrchestrationModule {}
