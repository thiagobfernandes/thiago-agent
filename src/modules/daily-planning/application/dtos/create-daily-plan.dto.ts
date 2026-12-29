import { FindDailyPlanDTO } from './find-daily-plan.dto.js'

export type CreateDailyPlanDTO = FindDailyPlanDTO & {
  /** Itens já organizados, na ordem em que devem aparecer. */
  items: string[]
}
