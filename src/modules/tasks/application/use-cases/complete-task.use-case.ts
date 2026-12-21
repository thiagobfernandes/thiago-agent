import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { CompleteTaskDTO } from '../dtos/complete-task.dto.js'
import { TaskOutputDTO } from '../dtos/task-output.dto.js'
import { TaskTransitionService } from '../services/task-transition.service.js'

@Injectable()
export class CompleteTaskUseCase implements UseCasePort<CompleteTaskDTO, TaskOutputDTO> {
  constructor(private readonly taskTransitionService: TaskTransitionService) {}

  async execute(completeTaskDTO: CompleteTaskDTO): Promise<TaskOutputDTO> {
    return this.taskTransitionService.apply(completeTaskDTO.taskId, (taskEntity) => taskEntity.complete(completeTaskDTO))
  }
}
