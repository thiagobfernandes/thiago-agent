import { DailyPlanItemEntity } from '../../domain/entities/daily-plan-item.entity.js'
import { DailyPlanItemStatusEnum } from '../../domain/enums/daily-plan-item-status.enum.js'

export class DailyPlanItemOutputDTO {
  position!: number
  text!: string
  status!: DailyPlanItemStatusEnum

  static fromEntity(dailyPlanItemEntity: DailyPlanItemEntity): DailyPlanItemOutputDTO {
    const dailyPlanItemOutputDTO = new DailyPlanItemOutputDTO()
    dailyPlanItemOutputDTO.position = dailyPlanItemEntity.position
    dailyPlanItemOutputDTO.text = dailyPlanItemEntity.text
    dailyPlanItemOutputDTO.status = dailyPlanItemEntity.status
    return dailyPlanItemOutputDTO
  }
}

export class DailyPlanOutputDTO {
  planDate!: string
  items!: DailyPlanItemOutputDTO[]

  /** Os itens já chegam ordenados pela posição. */
  static fromEntities(planDate: string, dailyPlanItemEntities: DailyPlanItemEntity[]): DailyPlanOutputDTO {
    const dailyPlanOutputDTO = new DailyPlanOutputDTO()
    dailyPlanOutputDTO.planDate = planDate
    dailyPlanOutputDTO.items = dailyPlanItemEntities.map((dailyPlanItemEntity) => DailyPlanItemOutputDTO.fromEntity(dailyPlanItemEntity))
    return dailyPlanOutputDTO
  }
}
