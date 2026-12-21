import { CorrelationContext } from '../context/correlation-context.js'
import { LogEventEnum } from './log-event.enum.js'
import { StructuredLoggerService } from './structured-logger.service.js'

function captureLines(stream: NodeJS.WriteStream): string[] {
  const lines: string[] = []
  vi.spyOn(stream, 'write').mockImplementation((chunk: string | Uint8Array) => {
    lines.push(String(chunk))
    return true
  })
  return lines
}

describe('StructuredLoggerService', () => {
  afterEach(() => vi.restoreAllMocks())

  it('should write a text line with bracketed info and the message last when logging fields', () => {
    const lines = captureLines(process.stdout)
    const structuredLogger = new StructuredLoggerService()

    CorrelationContext.run({ taskId: 'task-1', requestId: 'req-1' }, () => {
      structuredLogger.log({ event: LogEventEnum.AGENT_EXECUTION_STARTED, message: 'agent started', agentId: 'developer' }, 'Tracker')
    })

    expect(lines[0]).toMatch(
      /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}\] \[INFO \] \[Tracker\] \[requestId=req-1\] \[taskId=task-1\] \[agentId=developer\] agent started\n$/,
    )
  })

  it('should redact sensitive fields and never print raw objects when logging', () => {
    const lines = captureLines(process.stdout)
    const structuredLogger = new StructuredLoggerService()

    structuredLogger.log({ event: LogEventEnum.APPLICATION_LOG, prompt: 'segredo', nested: { apiKey: 'sk-123' } })

    expect(lines[0]).toContain('[prompt=[REDACTED]]')
    expect(lines[0]).toContain('[nested={"apiKey":"[REDACTED]"}]')
    expect(lines[0]).not.toContain('segredo')
    expect(lines[0]).not.toContain('sk-123')
  })

  it('should use the event as message and append the error and its stack to stderr when logging an error', () => {
    const lines = captureLines(process.stderr)
    const structuredLogger = new StructuredLoggerService()

    structuredLogger.error({ event: LogEventEnum.JOB_FAILED, error: new Error('falhou') }, 'Processor')

    expect(lines[0]).toContain('[ERROR] [Processor] job.failed - Error: falhou\n    Error: falhou')
  })

  it('should accept plain string messages from the Nest Logger', () => {
    const lines = captureLines(process.stdout)
    const structuredLogger = new StructuredLoggerService()

    structuredLogger.log('Nest application successfully started', 'NestApplication')

    expect(lines[0]).toMatch(/\[INFO \] \[NestApplication\] Nest application successfully started\n$/)
  })
})
