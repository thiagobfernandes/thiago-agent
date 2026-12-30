import type { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { DailyPlanItemStatusEnum } from '../../domain/enums/daily-plan-item-status.enum.js'
import { CreateDailyPlanUseCase } from './create-daily-plan.use-case.js'
import { InMemoryDailyPlanItemRepository } from './testing/in-memory-daily-plan-item.repository.js'

// 02:30 UTC do dia 23 ainda é 22/12 em São Paulo.
const referenceDate = new Date('2026-12-23T02:30:00Z')

function buildUseCase() {
  const dailyPlanItemRepository = new InMemoryDailyPlanItemRepository()
  const unitOfWork = {
    run: async <Result>(work: () => Promise<Result>) => work(),
    afterCommit: async (callback: () => Promise<void> | void) => callback(),
  } satisfies UnitOfWorkPort
  return { dailyPlanItemRepository, createDailyPlanUseCase: new CreateDailyPlanUseCase(dailyPlanItemRepository.asPort(), unitOfWork) }
}

describe('CreateDailyPlanUseCase', () => {
  it('should create the items on today in Sao Paulo in the given order when the plan is new', async () => {
    const { dailyPlanItemRepository, createDailyPlanUseCase } = buildUseCase()

    const dailyPlanOutputDTO = await createDailyPlanUseCase.execute({ requesterId: 'owner', items: ['Academia', ' Mercado ', 'Ler 20 páginas'], referenceDate })

    expect(dailyPlanOutputDTO).toEqual({
      planDate: '2026-12-22',
      items: [
        { position: 1, text: 'Academia', status: DailyPlanItemStatusEnum.PENDING },
        { position: 2, text: 'Mercado', status: DailyPlanItemStatusEnum.PENDING },
        { position: 3, text: 'Ler 20 páginas', status: DailyPlanItemStatusEnum.PENDING },
      ],
    })
    expect(await dailyPlanItemRepository.findAllByPlanDate('owner', '2026-12-22')).toHaveLength(3)
  })

  it('should append after the items already planned when today already has a plan', async () => {
    const { createDailyPlanUseCase } = buildUseCase()
    await createDailyPlanUseCase.execute({ requesterId: 'owner', items: ['Academia'], referenceDate })

    const dailyPlanOutputDTO = await createDailyPlanUseCase.execute({ requesterId: 'owner', items: ['Mercado'], referenceDate })

    expect(dailyPlanOutputDTO.items.map((item) => [item.position, item.text])).toEqual([
      [1, 'Academia'],
      [2, 'Mercado'],
    ])
  })

  it('should ignore blank entries when the list has empty lines', async () => {
    const { createDailyPlanUseCase } = buildUseCase()

    const dailyPlanOutputDTO = await createDailyPlanUseCase.execute({ requesterId: 'owner', items: ['Academia', '  ', ''], referenceDate })

    expect(dailyPlanOutputDTO.items).toHaveLength(1)
  })

  it('should refuse and save nothing when the list is empty', async () => {
    const { dailyPlanItemRepository, createDailyPlanUseCase } = buildUseCase()

    await expect(createDailyPlanUseCase.execute({ requesterId: 'owner', items: [' '], referenceDate })).rejects.toBeInstanceOf(DomainException)
    expect(dailyPlanItemRepository.items.size).toBe(0)
  })
})
