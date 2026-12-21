import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { FailTaskDTO } from '../dtos/fail-task.dto.js'
import { TaskOutputDTO } from '../dtos/task-output.dto.js'
import { TaskTransitionService } from '../services/task-transition.service.js'

@Injectable()
export class FailTaskUseCase implements UseCasePort<FailTaskDTO, TaskOutputDTO> {
  constructor(private readonly taskTransitionService: TaskTransitionService) {}

  async execute(failTaskDTO: FailTaskDTO): Promise<TaskOutputDTO> {
    return this.taskTransitionService.apply(failTaskDTO.taskId, (taskEntity) => taskEntity.fail(failTaskDTO.failureReason))
  }
}
