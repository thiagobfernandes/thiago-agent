import { ProjectStatusEnum } from '../enums/project-status.enum.js'

export type ProjectFilterType = {
  id?: string
  slug?: string
  status?: ProjectStatusEnum
}
