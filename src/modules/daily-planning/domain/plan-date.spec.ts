import { nextPlanDate, toPlanDate } from './plan-date.js'

describe('plan date', () => {
  it('should still be the previous day in Sao Paulo when it is past midnight in UTC', () => {
    expect(toPlanDate(new Date('2026-12-23T02:30:00Z'))).toBe('2026-12-22')
  })

  it('should be the new day in Sao Paulo when it is past midnight there', () => {
    expect(toPlanDate(new Date('2026-12-23T03:00:00Z'))).toBe('2026-12-23')
  })

  it('should return the following day when asked for the next date', () => {
    expect(nextPlanDate('2026-12-22')).toBe('2026-12-23')
  })

  it('should cross the month and the year when the date is the last day of the year', () => {
    expect(nextPlanDate('2026-12-31')).toBe('2027-01-01')
  })
})
