import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { DailyPlanItemStatusEnum } from '../enums/daily-plan-item-status.enum.js'
import { DailyPlanItemEntity } from './daily-plan-item.entity.js'

function buildItem() {
  return DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-22', text: '  Academia  ', position: 1 })
}

describe('DailyPlanItemEntity', () => {
  it('should start pending with the trimmed text when created', () => {
    const dailyPlanItemEntity = buildItem()

    expect(dailyPlanItemEntity.toProps()).toMatchObject({
      requesterId: 'owner',
      planDate: '2026-12-22',
      text: 'Academia',
      position: 1,
      status: DailyPlanItemStatusEnum.PENDING,
    })
  })

  it('should reject the item when the text is empty', () => {
    expect(() => DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-22', text: ' ', position: 1 })).toThrow(DomainException)
  })

  it('should reject the item when the position is not a positive integer', () => {
    expect(() => DailyPlanItemEntity.create({ requesterId: 'owner', planDate: '2026-12-22', text: 'Academia', position: 0 })).toThrow(DomainException)
  })

  it('should become done and stay done when completed twice', () => {
    const dailyPlanItemEntity = buildItem()

    dailyPlanItemEntity.complete()
    dailyPlanItemEntity.complete()

    expect(dailyPlanItemEntity.status).toBe(DailyPlanItemStatusEnum.DONE)
  })

  it('should change the date and the position when a pending item is moved', () => {
    const dailyPlanItemEntity = buildItem()

    dailyPlanItemEntity.moveTo('2026-12-23', 3)

    expect(dailyPlanItemEntity.toProps()).toMatchObject({ planDate: '2026-12-23', position: 3, status: DailyPlanItemStatusEnum.PENDING })
  })

  it('should refuse with conflict when a done item is moved', () => {
    const dailyPlanItemEntity = buildItem()
    dailyPlanItemEntity.complete()

    let error: unknown
    try {
      dailyPlanItemEntity.moveTo('2026-12-23', 1)
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(DomainException)
    expect((error as DomainException).status).toBe(ExceptionStatusEnum.CONFLICT)
    expect(dailyPlanItemEntity.planDate).toBe('2026-12-22')
  })
})
