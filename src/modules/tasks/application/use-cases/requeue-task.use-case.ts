import { randomUUID } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { OutboxService } from '../../../../shared/outbox/index.js'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { TaskQueuePort } from '../../domain/ports/task-queue.port.js'
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { TaskOutputDTO } from '../dtos/task-output.dto.js'

export const TASK_RESUME_OPERATION = 'resume'
export const TASK_RECOVER_OPERATION = 'recover'

// A mesma execução volta para a fila: o diário de etapas devolve o que terminou e só o resto roda de novo.
@Injectable()
export class RequeueTaskUseCase implements UseCasePort<string, TaskOutputDTO> {
  constructor(
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly taskRepository: TaskRepositoryPort,
    private readonly taskQueue: TaskQueuePort,
    private readonly outbox?: OutboxService,
  ) {}

  async execute(taskId: string): Promise<TaskOutputDTO> {
    return this.unitOfWork.run(async () => {
      const taskEntity = await this.taskRepository.findOneById(taskId)
      const reopenReview = taskEntity.isReviewRejected
      taskEntity.requeue()
      const savedTaskEntity = await this.taskRepository.save(taskEntity)
      await this.dispatchResume(taskId, reopenReview)
      return TaskOutputDTO.fromEntity(savedTaskEntity)
    })
  }

  // Na outbox, a retomada é gravada junto com o estado: uma queda logo depois do commit não perde a entrada na fila.
  private async dispatchResume(taskId: string, reopenReview: boolean): Promise<void> {
    if (!this.outbox) return this.unitOfWork.afterCommit(() => this.taskQueue.enqueueResume(taskId, { reopenReview }))
    await this.outbox.enqueue({
      target: 'task-queue',
      operation: TASK_RESUME_OPERATION,
      idempotencyKey: `task-queue:resume:${taskId}:${randomUUID()}`,
      payload: { taskId, reopenReview },
    })
  }
}
