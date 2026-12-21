import { buildStartupAnnouncementText } from './startup-announcement-message.builder.js'

describe('buildStartupAnnouncementText', () => {
  it('should show the time and the date in Sao Paulo when the date is in UTC', () => {
    const startupAnnouncementText = buildStartupAnnouncementText(new Date('2026-12-16T17:05:00Z'))

    expect(startupAnnouncementText).toBe('James trouxe a salada de fruta e está on-line às 14:05 do dia 16/12')
  })

  it('should use the previous day in Sao Paulo when the UTC time has already turned the day', () => {
    const startupAnnouncementText = buildStartupAnnouncementText(new Date('2026-01-02T02:30:00Z'))

    expect(startupAnnouncementText).toBe('James trouxe a salada de fruta e está on-line às 23:30 do dia 01/01')
  })

  it('should pad the hour with two digits when the time is past midnight', () => {
    const startupAnnouncementText = buildStartupAnnouncementText(new Date('2026-03-05T03:07:00Z'))

    expect(startupAnnouncementText).toBe('James trouxe a salada de fruta e está on-line às 00:07 do dia 05/03')
  })
})
