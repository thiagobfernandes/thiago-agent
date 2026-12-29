import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { DailyPlanItemEntity } from '../../domain/entities/daily-plan-item.entity.js'
import { DailyPlanItemStatusEnum } from '../../domain/enums/daily-plan-item-status.enum.js'
import { DailyPlanItemOrmEntity } from './daily-plan-item.orm-entity.js'
import { DailyPlanItemTypeormRepository } from './daily-plan-item.typeorm.repository.js'

function buildRepository(ormRepository: Record<string, unknown>): DailyPlanItemTypeormRepository {
  return new DailyPlanItemTypeormRepository({ manager: { getRepository: () => ormRepository } } as unknown as TransactionalManager)
}

describe('DailyPlanItemTypeormRepository', () => {
  it('should filter by requester and plan date and order by position when finding the plan of a day', async () => {
    const dailyPlanItemEntity = DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-22', text: 'Academia', position: 1 })
    dailyPlanItemEntity.complete()
    const ormRepository = { find: vi.fn(async () => [DailyPlanItemOrmEntity.fromModel(dailyPlanItemEntity)]) }

    const dailyPlanItemEntities = await buildRepository(ormRepository).findAllByPlanDate('owner', '2026-12-22')

    expect(ormRepository.find).toHaveBeenCalledWith({ where: { requesterId: 'owner', planDate: '2026-12-22' }, order: { position: 'ASC' } })
    expect(dailyPlanItemEntities.map((item) => item.toProps())).toEqual([dailyPlanItemEntity.toProps()])
    expect(dailyPlanItemEntities[0].status).toBe(DailyPlanItemStatusEnum.DONE)
  })
})
