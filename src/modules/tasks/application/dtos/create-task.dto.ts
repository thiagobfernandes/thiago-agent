import { TaskOriginEnum } from '../../domain/enums/task-origin.enum.js'

export type CreateTaskDTO = {
  request: string
  origin: TaskOriginEnum
  requesterId?: string
}
