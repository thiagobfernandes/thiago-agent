import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { TaskJobStateEnum } from '../../domain/enums/task-job-state.enum.js'
import { TaskQueuePort } from '../../domain/ports/task-queue.port.js'

@Injectable()
export class FindTaskJobStateUseCase implements UseCasePort<string, TaskJobStateEnum> {
  constructor(private readonly taskQueue: TaskQueuePort) {}

  async execute(taskId: string): Promise<TaskJobStateEnum> {
    return this.taskQueue.findJobState(taskId)
  }
}
