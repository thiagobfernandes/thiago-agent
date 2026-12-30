import { RepositoryPort } from '../../../../shared/domain/ports/repository.port.js'
import { DailyPlanItemEntity } from '../entities/daily-plan-item.entity.js'
import { DailyPlanItemFilterType } from '../types/daily-plan-item-filter.type.js'

export abstract class DailyPlanItemRepositoryPort extends RepositoryPort<DailyPlanItemEntity, DailyPlanItemFilterType> {
  /** Itens do plano do solicitante naquela data ('YYYY-MM-DD'), ordenados pela posição. */
  abstract findAllByPlanDate(requesterId: string, planDate: string): Promise<DailyPlanItemEntity[]>
}
