import { OutboxService, OutboxHandlerRegistry, OutboxHandlerOutcomeEnum } from '../../../../shared/outbox/index.js'
import { TaskStatusEnum } from '../../domain/enums/task-status.enum.js'
import { Injectable } from '@nestjs/common'
import { TASK_RECOVER_OPERATION, TASK_RESUME_OPERATION } from './requeue-task.use-case.js'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { TaskEntity } from '../../domain/entities/task.entity.js'
import { TaskQueuePort } from '../../domain/ports/task-queue.port.js'
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { CreateTaskDTO } from '../dtos/create-task.dto.js'
import { TaskOutputDTO } from '../dtos/task-output.dto.js'

@Injectable()
export class CreateTaskUseCase implements UseCasePort<CreateTaskDTO, TaskOutputDTO> {
  constructor(
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly taskRepository: TaskRepositoryPort,
    private readonly taskQueue: TaskQueuePort,
    registry?: OutboxHandlerRegistry,
    private readonly outbox?: OutboxService,
  ) {
    registry?.register('task-queue', async (message) => {
      const task = await this.taskRepository.findOneById(String(message.payload.taskId))
      // O vigia também recoloca na fila uma execução iniciada cujo job sumiu; o diário protege as etapas que gravam.
      const recoverable = message.operation === TASK_RECOVER_OPERATION && task.status === TaskStatusEnum.RUNNING
      if (task.status !== TaskStatusEnum.QUEUED && !recoverable) return OutboxHandlerOutcomeEnum.DONE
      if (message.operation === TASK_RESUME_OPERATION) await this.taskQueue.enqueueResume(task.id, { reopenReview: message.payload.reopenReview === true })
      else await this.taskQueue.enqueue(task.id)
      return OutboxHandlerOutcomeEnum.DONE
    })
  }

  async execute(createTaskDTO: CreateTaskDTO, dispatch: 'immediate' | 'after-card' = 'immediate'): Promise<TaskOutputDTO> {
    return this.unitOfWork.run(async () => {
      const taskEntity = await this.taskRepository.save(TaskEntity.create(createTaskDTO))
      if (dispatch === 'immediate' && this.outbox)
        await this.outbox.enqueue({
          target: 'task-queue',
          operation: 'enqueue',
          idempotencyKey: 'task-queue:' + taskEntity.id,
          payload: { taskId: taskEntity.id },
        })
      else if (dispatch === 'immediate') await this.unitOfWork.afterCommit(() => this.taskQueue.enqueue(taskEntity.id))
      return TaskOutputDTO.fromEntity(taskEntity)
    })
  }
}
