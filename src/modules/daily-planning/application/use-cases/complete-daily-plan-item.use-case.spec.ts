import type { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { DailyPlanItemEntity } from '../../domain/entities/daily-plan-item.entity.js'
import { DailyPlanItemStatusEnum } from '../../domain/enums/daily-plan-item-status.enum.js'
import { CompleteDailyPlanItemUseCase } from './complete-daily-plan-item.use-case.js'
import { FindDailyPlanUseCase } from './find-daily-plan.use-case.js'
import { InMemoryDailyPlanItemRepository } from './testing/in-memory-daily-plan-item.repository.js'

const referenceDate = new Date('2026-12-22T15:00:00Z')

async function buildUseCases() {
  const dailyPlanItemRepository = new InMemoryDailyPlanItemRepository()
  for (const [index, text] of ['Academia', 'Mercado', 'Ler'].entries()) {
    await dailyPlanItemRepository.save(DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-22', text, position: index + 1 }))
  }
  const unitOfWork = {
    run: async <Result>(work: () => Promise<Result>) => work(),
    afterCommit: async (callback: () => Promise<void> | void) => callback(),
  } satisfies UnitOfWorkPort
  return {
    completeDailyPlanItemUseCase: new CompleteDailyPlanItemUseCase(dailyPlanItemRepository.asPort(), unitOfWork),
    findDailyPlanUseCase: new FindDailyPlanUseCase(dailyPlanItemRepository.asPort()),
  }
}

describe('CompleteDailyPlanItemUseCase', () => {
  it('should show the item as done in the next query when it is marked as done', async () => {
    const { completeDailyPlanItemUseCase, findDailyPlanUseCase } = await buildUseCases()

    await completeDailyPlanItemUseCase.execute({ requesterId: 'owner', positions: [1, 3], referenceDate })
    const dailyPlanOutputDTO = await findDailyPlanUseCase.execute({ requesterId: 'owner', referenceDate })

    expect(dailyPlanOutputDTO.items.map((item) => [item.position, item.status])).toEqual([
      [1, DailyPlanItemStatusEnum.DONE],
      [2, DailyPlanItemStatusEnum.PENDING],
      [3, DailyPlanItemStatusEnum.DONE],
    ])
  })

  it('should return the updated plan when the item is completed', async () => {
    const { completeDailyPlanItemUseCase } = await buildUseCases()

    const dailyPlanOutputDTO = await completeDailyPlanItemUseCase.execute({ requesterId: 'owner', positions: [2], referenceDate })

    expect(dailyPlanOutputDTO.items[1]).toEqual({ position: 2, text: 'Mercado', status: DailyPlanItemStatusEnum.DONE })
  })

  it('should fail with not found and complete nothing when a position does not exist in today plan', async () => {
    const { completeDailyPlanItemUseCase, findDailyPlanUseCase } = await buildUseCases()

    const error = await completeDailyPlanItemUseCase.execute({ requesterId: 'owner', positions: [1, 7], referenceDate }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(DomainException)
    expect((error as DomainException).status).toBe(ExceptionStatusEnum.NOT_FOUND)
    const dailyPlanOutputDTO = await findDailyPlanUseCase.execute({ requesterId: 'owner', referenceDate })
    expect(dailyPlanOutputDTO.items.every((item) => item.status === DailyPlanItemStatusEnum.PENDING)).toBe(true)
  })

  it('should fail with bad request when no position is given', async () => {
    const { completeDailyPlanItemUseCase } = await buildUseCases()

    const error = await completeDailyPlanItemUseCase.execute({ requesterId: 'owner', positions: [], referenceDate }).catch((caught: unknown) => caught)

    expect((error as DomainException).status).toBe(ExceptionStatusEnum.BAD_REQUEST)
  })
})
