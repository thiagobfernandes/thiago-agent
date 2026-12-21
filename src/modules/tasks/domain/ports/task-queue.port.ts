export abstract class TaskQueuePort {
  abstract enqueue(taskId: string): Promise<void>
}
