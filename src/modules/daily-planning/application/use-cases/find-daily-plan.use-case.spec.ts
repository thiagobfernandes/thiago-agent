import { DailyPlanItemEntity } from '../../domain/entities/daily-plan-item.entity.js'
import { FindDailyPlanUseCase } from './find-daily-plan.use-case.js'
import { InMemoryDailyPlanItemRepository } from './testing/in-memory-daily-plan-item.repository.js'

const referenceDate = new Date('2026-12-22T15:00:00Z')

async function buildUseCase() {
  const dailyPlanItemRepository = new InMemoryDailyPlanItemRepository()
  await dailyPlanItemRepository.save(DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-21', text: 'Ontem', position: 1 }))
  await dailyPlanItemRepository.save(DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-22', text: 'Segundo', position: 2 }))
  await dailyPlanItemRepository.save(DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-22', text: 'Primeiro', position: 1 }))
  await dailyPlanItemRepository.save(DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-23', text: 'Amanhã', position: 1 }))
  await dailyPlanItemRepository.save(DailyPlanItemEntity.create({ requesterId: 'other', planDate: '2026-12-22', text: 'De outra pessoa', position: 1 }))
  return new FindDailyPlanUseCase(dailyPlanItemRepository.asPort())
}

describe('FindDailyPlanUseCase', () => {
  it('should return only the items of today of the requester in position order when the plan is requested', async () => {
    const findDailyPlanUseCase = await buildUseCase()

    const dailyPlanOutputDTO = await findDailyPlanUseCase.execute({ requesterId: 'owner', referenceDate })

    expect(dailyPlanOutputDTO.planDate).toBe('2026-12-22')
    expect(dailyPlanOutputDTO.items.map((item) => item.text)).toEqual(['Primeiro', 'Segundo'])
  })

  it('should return an empty plan when the requester has nothing planned for today', async () => {
    const findDailyPlanUseCase = await buildUseCase()

    const dailyPlanOutputDTO = await findDailyPlanUseCase.execute({ requesterId: 'nobody', referenceDate })

    expect(dailyPlanOutputDTO).toEqual({ planDate: '2026-12-22', items: [] })
  })
})
