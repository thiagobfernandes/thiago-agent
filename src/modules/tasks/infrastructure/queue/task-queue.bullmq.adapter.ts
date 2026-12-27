import { InjectQueue } from '@nestjs/bullmq'
import { Injectable } from '@nestjs/common'
import { Queue } from 'bullmq'
import { TaskJobStateEnum } from '../../domain/enums/task-job-state.enum.js'
import { TaskQueuePort } from '../../domain/ports/task-queue.port.js'
import { TaskJobDataType, TaskResumeOptionsType } from '../../domain/types/task-job-data.type.js'
import { EXECUTE_TASK_JOB_NAME, TASK_QUEUE_NAME } from './task-queue.constant.js'

@Injectable()
export class TaskQueueBullmqAdapter extends TaskQueuePort {
  constructor(@InjectQueue(TASK_QUEUE_NAME) private readonly taskQueue: Queue<TaskJobDataType>) {
    super()
  }

  // Uma tentativa só: a task sai de QUEUED ao iniciar, então um retry automático cairia em transição inválida.
  // jobId = taskId impede enfileirar a mesma task duas vezes.
  async enqueue(taskId: string): Promise<void> {
    await this.removeFinishedJob(taskId)
    await this.taskQueue.add(EXECUTE_TASK_JOB_NAME, { taskId }, { jobId: taskId, attempts: 1, removeOnComplete: true })
  }

  async enqueueResume(taskId: string, taskResumeOptions: TaskResumeOptionsType): Promise<void> {
    await this.removeFinishedJob(taskId)
    await this.taskQueue.add(
      EXECUTE_TASK_JOB_NAME,
      { taskId, resumeRequested: true, reopenReview: taskResumeOptions.reopenReview },
      { jobId: taskId, attempts: 1, removeOnComplete: true },
    )
  }

  async findJobState(taskId: string): Promise<TaskJobStateEnum> {
    const state = await this.taskQueue.getJobState(taskId)
    if (state === 'active') return TaskJobStateEnum.ACTIVE
    if (state === 'failed' || state === 'completed') return TaskJobStateEnum.FINISHED
    return state === 'unknown' ? TaskJobStateEnum.MISSING : TaskJobStateEnum.WAITING
  }

  // O job antigo da mesma task (falho ou concluído) ainda ocupa o jobId e faria o add ser ignorado em silêncio.
  private async removeFinishedJob(taskId: string): Promise<void> {
    const previousJob = await this.taskQueue.getJob(taskId)
    if (previousJob && ((await previousJob.isFailed()) || (await previousJob.isCompleted()))) await previousJob.remove()
  }
}
