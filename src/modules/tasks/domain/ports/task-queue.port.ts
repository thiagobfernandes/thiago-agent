import type { TaskJobStateEnum } from '../enums/task-job-state.enum.js'
import type { TaskResumeOptionsType } from '../types/task-job-data.type.js'

export abstract class TaskQueuePort {
  abstract enqueue(taskId: string): Promise<void>
  abstract enqueueResume(taskId: string, taskResumeOptions: TaskResumeOptionsType): Promise<void>
  abstract findJobState(taskId: string): Promise<TaskJobStateEnum>
}
