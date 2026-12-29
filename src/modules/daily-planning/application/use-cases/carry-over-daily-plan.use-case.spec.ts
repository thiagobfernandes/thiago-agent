import type { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { DailyPlanItemEntity } from '../../domain/entities/daily-plan-item.entity.js'
import { DailyPlanItemStatusEnum } from '../../domain/enums/daily-plan-item-status.enum.js'
import { CarryOverDailyPlanUseCase } from './carry-over-daily-plan.use-case.js'
import { InMemoryDailyPlanItemRepository } from './testing/in-memory-daily-plan-item.repository.js'

const referenceDate = new Date('2026-12-22T15:00:00Z')

async function buildUseCase() {
  const dailyPlanItemRepository = new InMemoryDailyPlanItemRepository()
  const done = DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-22', text: 'Academia', position: 1 })
  done.complete()
  await dailyPlanItemRepository.save(done)
  await dailyPlanItemRepository.save(DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-22', text: 'Mercado', position: 2 }))
  await dailyPlanItemRepository.save(DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-22', text: 'Ler', position: 3 }))
  await dailyPlanItemRepository.save(DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-23', text: 'Dentista', position: 1 }))
  const unitOfWork = {
    run: async <Result>(work: () => Promise<Result>) => work(),
    afterCommit: async (callback: () => Promise<void> | void) => callback(),
  } satisfies UnitOfWorkPort
  return { dailyPlanItemRepository, carryOverDailyPlanUseCase: new CarryOverDailyPlanUseCase(dailyPlanItemRepository.asPort(), unitOfWork) }
}

describe('CarryOverDailyPlanUseCase', () => {
  it('should move the pending items after the ones already planned for tomorrow when asked to carry over', async () => {
    const { dailyPlanItemRepository, carryOverDailyPlanUseCase } = await buildUseCase()

    const carryOverDailyPlanOutputDTO = await carryOverDailyPlanUseCase.execute({ requesterId: 'owner', referenceDate })

    const storedTomorrowItems = await dailyPlanItemRepository.findAllByPlanDate('owner', '2026-12-23')
    expect(storedTomorrowItems.map((item) => [item.position, item.text])).toEqual([
      [1, 'Dentista'],
      [2, 'Mercado'],
      [3, 'Ler'],
    ])
    expect(carryOverDailyPlanOutputDTO.movedCount).toBe(2)
    expect(carryOverDailyPlanOutputDTO.dailyPlan).toEqual({
      planDate: '2026-12-23',
      items: [
        { position: 1, text: 'Dentista', status: DailyPlanItemStatusEnum.PENDING },
        { position: 2, text: 'Mercado', status: DailyPlanItemStatusEnum.PENDING },
        { position: 3, text: 'Ler', status: DailyPlanItemStatusEnum.PENDING },
      ],
    })
  })

  it('should keep the done items on today when the plan is carried over', async () => {
    const { dailyPlanItemRepository, carryOverDailyPlanUseCase } = await buildUseCase()

    await carryOverDailyPlanUseCase.execute({ requesterId: 'owner', referenceDate })

    const todayItems = await dailyPlanItemRepository.findAllByPlanDate('owner', '2026-12-22')
    expect(todayItems.map((item) => [item.text, item.status])).toEqual([['Academia', DailyPlanItemStatusEnum.DONE]])
  })

  it('should move nothing when every item of today is done', async () => {
    const { carryOverDailyPlanUseCase } = await buildUseCase()
    await carryOverDailyPlanUseCase.execute({ requesterId: 'owner', referenceDate })

    const carryOverDailyPlanOutputDTO = await carryOverDailyPlanUseCase.execute({ requesterId: 'owner', referenceDate })

    expect(carryOverDailyPlanOutputDTO.movedCount).toBe(0)
    expect(carryOverDailyPlanOutputDTO.dailyPlan.items).toHaveLength(3)
  })
})
