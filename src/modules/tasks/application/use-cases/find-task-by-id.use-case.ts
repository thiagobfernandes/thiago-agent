import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { TaskOutputDTO } from '../dtos/task-output.dto.js'

@Injectable()
export class FindTaskByIdUseCase implements UseCasePort<string, TaskOutputDTO> {
  constructor(private readonly taskRepository: TaskRepositoryPort) {}

  async execute(taskId: string): Promise<TaskOutputDTO> {
    const taskEntity = await this.taskRepository.findOneById(taskId)
    return TaskOutputDTO.fromEntity(taskEntity)
  }
}
