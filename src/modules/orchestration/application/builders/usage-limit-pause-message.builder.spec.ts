import { buildUsageLimitPauseText, buildUsageLimitResumeAt } from './usage-limit-pause-message.builder.js'

const NOW = new Date('2026-12-21T17:00:00Z')

describe('usage limit pause message', () => {
  it('should resume one minute after the reset informed by the provider', () => {
    expect(buildUsageLimitResumeAt(new Date('2026-12-21T20:00:00Z'), NOW)).toEqual(new Date('2026-12-21T20:01:00Z'))
  })

  it('should retry in 30 minutes when the reset is unknown or already passed', () => {
    expect(buildUsageLimitResumeAt(undefined, NOW)).toEqual(new Date('2026-12-21T17:30:00Z'))
    expect(buildUsageLimitResumeAt(new Date('2026-12-21T16:00:00Z'), NOW)).toEqual(new Date('2026-12-21T17:30:00Z'))
  })

  it('should tell the São Paulo time when the reset is known and say it keeps checking when it is not', () => {
    expect(buildUsageLimitPauseText(new Date('2026-12-21T20:00:00Z'), NOW, 'NOUS-002')).toContain('[NOUS-002]')
    expect(buildUsageLimitPauseText(new Date('2026-12-21T20:00:00Z'), NOW)).toContain('às 17:01 do dia 21/12')
    expect(buildUsageLimitPauseText(undefined, NOW)).toContain('confiro a cada 30 min')
  })
})
