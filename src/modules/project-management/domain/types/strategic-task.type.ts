export enum StrategicTaskStatusEnum {
  BACKLOG = 'backlog',
  TODO = 'todo',
  IN_PROGRESS = 'in_progress',
  BLOCKED = 'blocked',
  DONE = 'done',
  CANCELED = 'canceled',
}

export type StrategicTaskInputType = {
  projectId: string
  goalId?: string
  title: string
  description: string
  doneCriteria?: string
  status: StrategicTaskStatusEnum
  priority: 'low' | 'normal' | 'high' | 'urgent'
  checklistItems: { title: string; done: boolean }[]
}

export type StrategicTaskType = { id: string; title: string; status: string }
