import { FindDailyPlanDTO } from './find-daily-plan.dto.js'

export type CompleteDailyPlanItemDTO = FindDailyPlanDTO & {
  /** Números dos itens na lista de hoje. */
  positions: number[]
}
