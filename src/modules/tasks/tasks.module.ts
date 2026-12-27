import { OutboxModule } from '../../shared/outbox/index.js'
import { BullModule } from '@nestjs/bullmq'
import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { TaskTransitionService } from './application/services/task-transition.service.js'
import { CompleteTaskUseCase } from './application/use-cases/complete-task.use-case.js'
import { CreateTaskUseCase } from './application/use-cases/create-task.use-case.js'
import { FailTaskUseCase } from './application/use-cases/fail-task.use-case.js'
import { FindManyTasksUseCase } from './application/use-cases/find-many-tasks.use-case.js'
import { FindTaskByIdUseCase } from './application/use-cases/find-task-by-id.use-case.js'
import { FindTaskJobStateUseCase } from './application/use-cases/find-task-job-state.use-case.js'
import { RequeueTaskUseCase } from './application/use-cases/requeue-task.use-case.js'
import { StartTaskUseCase } from './application/use-cases/start-task.use-case.js'
import { TaskQueuePort } from './domain/ports/task-queue.port.js'
import { TaskRepositoryPort } from './domain/ports/task.repository.port.js'
import { TaskOrmEntity } from './infrastructure/persistence/task.orm-entity.js'
import { TaskTypeormRepository } from './infrastructure/persistence/task.typeorm.repository.js'
import { TaskQueueBullmqAdapter } from './infrastructure/queue/task-queue.bullmq.adapter.js'
import { TASK_QUEUE_NAME } from './infrastructure/queue/task-queue.constant.js'
import { TaskController } from './presentation/http/task.controller.js'

const useCases = [
  CreateTaskUseCase,
  FindTaskByIdUseCase,
  FindManyTasksUseCase,
  StartTaskUseCase,
  CompleteTaskUseCase,
  FailTaskUseCase,
  RequeueTaskUseCase,
  FindTaskJobStateUseCase,
]

@Module({
  imports: [OutboxModule, TypeOrmModule.forFeature([TaskOrmEntity]), BullModule.registerQueue({ name: TASK_QUEUE_NAME })],
  controllers: [TaskController],
  providers: [
    ...useCases,
    TaskTransitionService,
    { provide: TaskRepositoryPort, useClass: TaskTypeormRepository },
    { provide: TaskQueuePort, useClass: TaskQueueBullmqAdapter },
  ],
  exports: [...useCases],
})
export class TasksModule {}
