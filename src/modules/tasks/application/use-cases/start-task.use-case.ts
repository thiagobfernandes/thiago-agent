import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { TaskOutputDTO } from '../dtos/task-output.dto.js'
import { TaskTransitionService } from '../services/task-transition.service.js'

@Injectable()
export class StartTaskUseCase implements UseCasePort<string, TaskOutputDTO> {
  constructor(private readonly taskTransitionService: TaskTransitionService) {}

  async execute(taskId: string): Promise<TaskOutputDTO> {
    return this.taskTransitionService.apply(taskId, (taskEntity) => taskEntity.start())
  }
}
