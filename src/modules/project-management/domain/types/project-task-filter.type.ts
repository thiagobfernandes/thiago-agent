import { ProjectTaskStatusEnum } from '../enums/project-task-status.enum.js'

export type ProjectTaskFilterType = {
  id?: string
  projectId?: string
  code?: string
  status?: ProjectTaskStatusEnum
  demandId?: string
}
