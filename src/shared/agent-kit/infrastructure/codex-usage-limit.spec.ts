import { extractCodexResetsAt, isCodexUsageLimit } from './codex-usage-limit.js'

describe('codex usage limit', () => {
  const now = new Date(2026, 11, 31, 1, 30)

  it('should recognize the Codex quota message when the error mentions the usage limit', () => {
    expect(isCodexUsageLimit(new Error("You've hit your usage limit."))).toBe(true)
    expect(isCodexUsageLimit(new Error('Authentication failed'))).toBe(false)
    expect(isCodexUsageLimit('usage limit')).toBe(false)
  })

  it('should return the same day when the reset time is still ahead', () => {
    const resetsAt = extractCodexResetsAt('or try again at 4:09 AM.', now)

    expect(resetsAt).toEqual(new Date(2026, 11, 31, 4, 9))
  })

  it('should roll to the next day when the reset time already passed', () => {
    const resetsAt = extractCodexResetsAt('try again at 12:15 AM', now)

    expect(resetsAt).toEqual(new Date(2027, 0, 1, 0, 15))
  })

  it('should read afternoon hours and an explicit date when Codex gives one', () => {
    expect(extractCodexResetsAt('try again at 3:05 PM', now)).toEqual(new Date(2026, 11, 31, 15, 5))
    expect(extractCodexResetsAt('try again at Jan 3rd, 2027 4:09 AM.', now)).toEqual(new Date(2027, 0, 3, 4, 9))
  })

  it('should return nothing when the message has no reset time', () => {
    expect(extractCodexResetsAt('Codex usage limit reached', now)).toBeUndefined()
  })
})
