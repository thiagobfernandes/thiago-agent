import { DateRangeFilterType } from '../../../../shared/domain/types/find-many-options.type.js'
import { TaskOriginEnum } from '../enums/task-origin.enum.js'
import { TaskStatusEnum } from '../enums/task-status.enum.js'

export type TaskFilterType = {
  status?: TaskStatusEnum | TaskStatusEnum[]
  origin?: TaskOriginEnum
  requesterId?: string
  request?: string
  createdAt?: DateRangeFilterType
}
