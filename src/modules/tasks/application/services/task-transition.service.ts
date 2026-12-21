import { Injectable } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { TaskEntity } from '../../domain/entities/task.entity.js'
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { TaskOutputDTO } from '../dtos/task-output.dto.js'

export type TaskTransitionType = (taskEntity: TaskEntity) => void

@Injectable()
export class TaskTransitionService {
  constructor(
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly taskRepository: TaskRepositoryPort,
  ) {}

  async apply(taskId: string, taskTransition: TaskTransitionType): Promise<TaskOutputDTO> {
    return this.unitOfWork.run(async () => {
      const taskEntity = await this.taskRepository.findOneById(taskId)
      taskTransition(taskEntity)
      return TaskOutputDTO.fromEntity(await this.taskRepository.save(taskEntity))
    })
  }
}
