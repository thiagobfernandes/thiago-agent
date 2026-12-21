import { Injectable } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { TaskQueuePort } from '../../domain/ports/task-queue.port.js'
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { TaskOutputDTO } from '../dtos/task-output.dto.js'

// A mesma execução volta para a fila: o diário de etapas devolve o que terminou e só o resto roda de novo.
@Injectable()
export class RequeueTaskUseCase implements UseCasePort<string, TaskOutputDTO> {
  constructor(
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly taskRepository: TaskRepositoryPort,
    private readonly taskQueue: TaskQueuePort,
  ) {}

  async execute(taskId: string): Promise<TaskOutputDTO> {
    return this.unitOfWork.run(async () => {
      const taskEntity = await this.taskRepository.findOneById(taskId)
      const reopenReview = taskEntity.isReviewRejected
      taskEntity.requeue()
      const savedTaskEntity = await this.taskRepository.save(taskEntity)
      await this.unitOfWork.afterCommit(() => this.taskQueue.enqueueResume(taskId, { reopenReview }))
      return TaskOutputDTO.fromEntity(savedTaskEntity)
    })
  }
}
