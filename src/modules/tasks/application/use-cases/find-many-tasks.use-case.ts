import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { FindManyOptionsType } from '../../../../shared/domain/types/find-many-options.type.js'
import { TaskRepositoryPort } from '../../domain/ports/task.repository.port.js'
import { TaskFilterType } from '../../domain/types/task-filter.type.js'
import { TaskOutputDTO } from '../dtos/task-output.dto.js'

@Injectable()
export class FindManyTasksUseCase implements UseCasePort<FindManyOptionsType<TaskFilterType>, [TaskOutputDTO[], number]> {
  constructor(private readonly taskRepository: TaskRepositoryPort) {}

  async execute(findManyOptions: FindManyOptionsType<TaskFilterType>): Promise<[TaskOutputDTO[], number]> {
    const [taskEntities, count] = await this.taskRepository.findMany(findManyOptions)
    return [taskEntities.map((taskEntity) => TaskOutputDTO.fromEntity(taskEntity)), count]
  }
}
