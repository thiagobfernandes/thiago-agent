import { InjectQueue } from '@nestjs/bullmq'
import { Injectable } from '@nestjs/common'
import { Queue } from 'bullmq'
import { TaskQueuePort } from '../../domain/ports/task-queue.port.js'
import { TaskJobDataType } from '../../domain/types/task-job-data.type.js'
import { EXECUTE_TASK_JOB_NAME, TASK_QUEUE_NAME } from './task-queue.constant.js'

@Injectable()
export class TaskQueueBullmqAdapter extends TaskQueuePort {
  constructor(@InjectQueue(TASK_QUEUE_NAME) private readonly taskQueue: Queue<TaskJobDataType>) {
    super()
  }

  // Uma tentativa só: a task sai de QUEUED ao iniciar, então um retry automático cairia em transição inválida.
  // jobId = taskId impede enfileirar a mesma task duas vezes.
  async enqueue(taskId: string): Promise<void> {
    await this.taskQueue.add(EXECUTE_TASK_JOB_NAME, { taskId }, { jobId: taskId, attempts: 1, removeOnComplete: true })
  }
}
