import { formatCommandOutcome, limitToolOutput, MAX_TOOL_OUTPUT_CHARS } from './command-output.formatter.js'

describe('command output formatter (RM-022)', () => {
  const longOutput = 'linha de log\n'.repeat(10_000) + 'Tests 1 failed | 99 passed'

  it('should keep short outputs intact', () => {
    expect(limitToolOutput('ok')).toBe('ok')
  })

  it('should keep the beginning and the end of a long output and say how much was cut', () => {
    const limited = limitToolOutput(longOutput)
    expect(limited.length).toBeLessThan(MAX_TOOL_OUTPUT_CHARS + 100)
    expect(limited).toMatch(/\[saída truncada: \d+ caracteres omitidos no meio\]/)
    expect(limited.endsWith('Tests 1 failed | 99 passed')).toBe(true)
  })

  it('should state the result from the exit code, never from the text', () => {
    expect(formatCommandOutcome({ exitCode: 1, output: 'All tests passed' })).toMatch(/^\[comando FALHOU com código 1\]/)
    expect(formatCommandOutcome({ exitCode: 0, output: longOutput })).toMatch(/^\[comando terminou com código 0\]/)
  })

  it('should never let an interrupted command look verified, even when the cut output says it passed', () => {
    const formatted = formatCommandOutcome({ interrupted: true, output: 'Tests 100 passed' })
    expect(formatted).toMatch(/^\[resultado NÃO verificado/)
    expect(formatted).not.toMatch(/código 0/)
  })
})
