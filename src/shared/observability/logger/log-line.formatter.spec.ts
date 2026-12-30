import { LogLevelEnum } from './log-level.enum.js'
import { LogLineFormatter } from './log-line.formatter.js'

const logLine = {
  timestamp: new Date(2026, 11, 16, 14, 12, 0, 7),
  logLevel: LogLevelEnum.WARN,
  context: 'RequestContextMiddleware',
  message: '<-- GET /tasks 404 3ms',
  fields: { requestId: 'req-1', taskId: undefined },
}

describe('LogLineFormatter', () => {
  it('should format plain text without escape codes when colors are disabled', () => {
    const formattedLine = new LogLineFormatter(false).format(logLine)

    expect(formattedLine).toBe('[2026-12-16 14:12:00.007] [WARN ] [RequestContextMiddleware] [requestId=req-1] <-- GET /tasks 404 3ms')
  })

  it('should highlight the agent right after the level when the line belongs to one', () => {
    const formatAgentLine = (agentRole: string) => new LogLineFormatter(false).format({ ...logLine, fields: { agentRole } })

    expect(formatAgentLine('project_manager')).toContain('[WARN ] [🧑‍💼 ATLAS] [RequestContextMiddleware] [agentRole=project_manager]')
    expect(formatAgentLine('argos')).toContain('[WARN ] [👁️ ARGOS] ')
    expect(formatAgentLine('study_guide')).toContain('[WARN ] [🤖 STUDY_GUIDE] ')
  })

  it('should color the message with the level color when colors are enabled', () => {
    const formattedLine = new LogLineFormatter(true).format(logLine)

    expect(formattedLine).toContain('\u001b[33m<-- GET /tasks 404 3ms\u001b[39m')
    expect(formattedLine).toContain('\u001b[36m[requestId=req-1]\u001b[39m')
  })
})
