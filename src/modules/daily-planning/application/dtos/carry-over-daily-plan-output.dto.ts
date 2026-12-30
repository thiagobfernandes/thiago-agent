import { DailyPlanOutputDTO } from './daily-plan-output.dto.js'

export class CarryOverDailyPlanOutputDTO {
  movedCount!: number
  /** Plano do dia seguinte, já com os itens levados. */
  dailyPlan!: DailyPlanOutputDTO

  static from(movedCount: number, dailyPlan: DailyPlanOutputDTO): CarryOverDailyPlanOutputDTO {
    const carryOverDailyPlanOutputDTO = new CarryOverDailyPlanOutputDTO()
    carryOverDailyPlanOutputDTO.movedCount = movedCount
    carryOverDailyPlanOutputDTO.dailyPlan = dailyPlan
    return carryOverDailyPlanOutputDTO
  }
}
