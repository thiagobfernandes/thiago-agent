import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../../shared/infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { DailyPlanItemEntity } from '../../domain/entities/daily-plan-item.entity.js'
import { DailyPlanItemRepositoryPort } from '../../domain/ports/daily-plan-item.repository.port.js'
import { DailyPlanItemFilterType } from '../../domain/types/daily-plan-item-filter.type.js'
import { DailyPlanItemOrmEntity } from './daily-plan-item.orm-entity.js'

@Injectable()
export class DailyPlanItemTypeormRepository
  extends BaseRepository<DailyPlanItemOrmEntity, DailyPlanItemEntity, DailyPlanItemFilterType>
  implements DailyPlanItemRepositoryPort
{
  protected readonly resourceName = 'DailyPlanItem'
  protected readonly resourceLabel = 'Item do plano'

  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, DailyPlanItemOrmEntity)
  }

  async findAllByPlanDate(requesterId: string, planDate: string): Promise<DailyPlanItemEntity[]> {
    const dailyPlanItemOrmEntities = await this.repository.find({ where: { requesterId, planDate }, order: { position: 'ASC' } })
    return dailyPlanItemOrmEntities.map((dailyPlanItemOrmEntity) => dailyPlanItemOrmEntity.toModel())
  }
}
