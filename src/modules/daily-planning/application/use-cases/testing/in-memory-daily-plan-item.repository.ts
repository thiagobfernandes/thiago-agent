import { DailyPlanItemEntity } from '../../../domain/entities/daily-plan-item.entity.js'
import type { DailyPlanItemRepositoryPort } from '../../../domain/ports/daily-plan-item.repository.port.js'

// Só para os specs dos casos de uso: guarda e devolve cópias, como o banco faria.
// Assim, mudar uma entidade lida sem chamar save não altera o que está guardado.
export class InMemoryDailyPlanItemRepository implements Pick<DailyPlanItemRepositoryPort, 'save' | 'findAllByPlanDate'> {
  readonly items = new Map<string, DailyPlanItemEntity>()

  async save(dailyPlanItemEntity: DailyPlanItemEntity): Promise<DailyPlanItemEntity> {
    this.items.set(dailyPlanItemEntity.id, DailyPlanItemEntity.restore(dailyPlanItemEntity.toProps()))
    return DailyPlanItemEntity.restore(dailyPlanItemEntity.toProps())
  }

  async findAllByPlanDate(requesterId: string, planDate: string): Promise<DailyPlanItemEntity[]> {
    return [...this.items.values()]
      .filter((dailyPlanItemEntity) => dailyPlanItemEntity.requesterId === requesterId && dailyPlanItemEntity.planDate === planDate)
      .sort((first, second) => first.position - second.position)
      .map((dailyPlanItemEntity) => DailyPlanItemEntity.restore(dailyPlanItemEntity.toProps()))
  }

  asPort(): DailyPlanItemRepositoryPort {
    return this as unknown as DailyPlanItemRepositoryPort
  }
}
