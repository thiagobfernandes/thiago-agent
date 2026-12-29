export enum StrategicTaskStatusEnum {
  BACKLOG = 'backlog',
  TODO = 'todo',
  IN_PROGRESS = 'in_progress',
  BLOCKED = 'blocked',
  DONE = 'done',
  CANCELED = 'canceled',
}

export type StrategicTaskInputType = {
  // Projeto do NOUS sem vínculo: a tarefa nasce sem projeto no tbfernandes, identificada pela tag.
  projectId?: string
  goalId?: string
  title: string
  description: string
  doneCriteria?: string
  status: StrategicTaskStatusEnum
  priority: 'low' | 'normal' | 'high' | 'urgent'
  checklistItems: { title: string; done: boolean }[]
  dueDate?: string
  tag?: string
}

export type StrategicTaskContentType = Omit<StrategicTaskInputType, 'projectId' | 'goalId' | 'status' | 'tag'>

export type StrategicTaskType = { id: string; title: string; status: string }
