import { buildSaoPauloDayStart } from './sao-paulo-day.builder.js'

describe('buildSaoPauloDayStart', () => {
  it('should start the day in Sao Paulo when the server clock is already on the next UTC day', () => {
    const saoPauloDayStart = buildSaoPauloDayStart(new Date('2026-12-31T01:30:00Z'))

    expect(saoPauloDayStart.toISOString()).toBe('2026-12-30T03:00:00.000Z')
  })
})
