import { DailyPlanItemStatusEnum } from '../enums/daily-plan-item-status.enum.js'

export type DailyPlanItemFilterType = {
  requesterId?: string
  planDate?: string
  status?: DailyPlanItemStatusEnum | DailyPlanItemStatusEnum[]
}
