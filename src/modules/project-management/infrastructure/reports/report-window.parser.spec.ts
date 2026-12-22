import { parseReportWindow } from './report-window.parser.js'

describe('parseReportWindow', () => {
  const now = new Date('2026-12-22T15:00:00Z')

  it('should default to the last seven days including today', () => {
    expect(parseReportWindow([], now)).toEqual({ from: new Date('2026-12-16T00:00:00Z'), to: new Date('2026-12-23T00:00:00Z') })
  })

  it('should accept an explicit window', () => {
    expect(parseReportWindow(['--from=2026-12-01', '--to=2026-12-08'], now)).toEqual({
      from: new Date('2026-12-01T00:00:00Z'),
      to: new Date('2026-12-08T00:00:00Z'),
    })
  })

  it.each([[['--from=2026-12-08', '--to=2026-12-01']], [['--since=2026-12-01']], [['--from=2026-13-40']]])('should refuse %j', (args) =>
    expect(() => parseReportWindow(args, now)).toThrow(),
  )
})
