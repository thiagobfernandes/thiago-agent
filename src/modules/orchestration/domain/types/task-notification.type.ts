import type { TaskOriginEnum } from '../../../tasks/index.js'

export type TaskNotificationType = {
  taskId: string
  origin: TaskOriginEnum
  requesterId?: string
  text: string
}
