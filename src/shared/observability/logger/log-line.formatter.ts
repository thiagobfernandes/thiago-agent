import { styleText } from 'node:util'
import { findAgentLogBadge } from './agent-log-badge.js'
import { SerializedErrorType } from './log-sanitizer.js'
import { LogLevelEnum } from './log-level.enum.js'

type TextStyleType = Parameters<typeof styleText>[0]

export type LogLineType = {
  timestamp: Date
  logLevel: LogLevelEnum
  context?: string
  message: string
  fields: Record<string, unknown>
  error?: SerializedErrorType
}

const LEVEL_STYLES: Record<LogLevelEnum, TextStyleType> = {
  [LogLevelEnum.VERBOSE]: 'cyan',
  [LogLevelEnum.DEBUG]: 'magenta',
  [LogLevelEnum.INFO]: 'green',
  [LogLevelEnum.WARN]: 'yellow',
  [LogLevelEnum.ERROR]: 'red',
  [LogLevelEnum.FATAL]: ['bold', 'red'],
}

const LEVEL_LABEL_WIDTH = 5

export class LogLineFormatter {
  constructor(private readonly colorize: boolean) {}

  format(logLine: LogLineType): string {
    const levelStyle = LEVEL_STYLES[logLine.logLevel]
    const agentLogBadge = findAgentLogBadge(logLine.fields.agentRole)
    const header = [
      this.style('gray', this.bracket(this.formatTimestamp(logLine.timestamp))),
      this.style(levelStyle, this.bracket(logLine.logLevel.toUpperCase().padEnd(LEVEL_LABEL_WIDTH))),
      agentLogBadge ? this.style(agentLogBadge.style, this.bracket(agentLogBadge.label)) : undefined,
      logLine.context ? this.style('blueBright', this.bracket(logLine.context)) : undefined,
      ...this.formatFields(logLine.fields),
    ]
    const line = [...header, this.style(levelStyle, this.buildMessage(logLine))].filter(Boolean).join(' ')
    return logLine.error?.stack ? `${line}\n${this.style('gray', this.indent(logLine.error.stack))}` : line
  }

  private formatFields(fields: Record<string, unknown>): string[] {
    return Object.entries(fields)
      .filter(([, fieldValue]) => fieldValue !== undefined && fieldValue !== null && fieldValue !== '')
      .map(([fieldName, fieldValue]) => this.style('cyan', this.bracket(`${fieldName}=${this.formatValue(fieldValue)}`)))
  }

  private buildMessage(logLine: LogLineType): string {
    return logLine.error ? `${logLine.message} - ${this.formatError(logLine.error)}` : logLine.message
  }

  private formatError(serializedError: SerializedErrorType): string {
    const errorPrefix = serializedError.identifier ? `${serializedError.identifier}: ` : `${serializedError.name}: `
    return `${errorPrefix}${serializedError.message}`
  }

  private formatValue(fieldValue: unknown): string {
    return typeof fieldValue === 'string' ? fieldValue : JSON.stringify(fieldValue)
  }

  private formatTimestamp(timestamp: Date): string {
    const pad = (value: number, length = 2): string => String(value).padStart(length, '0')
    const date = `${timestamp.getFullYear()}-${pad(timestamp.getMonth() + 1)}-${pad(timestamp.getDate())}`
    const time = `${pad(timestamp.getHours())}:${pad(timestamp.getMinutes())}:${pad(timestamp.getSeconds())}.${pad(timestamp.getMilliseconds(), 3)}`
    return `${date} ${time}`
  }

  private bracket(text: string): string {
    return `[${text}]`
  }

  private indent(text: string): string {
    return text
      .split('\n')
      .map((textLine) => `    ${textLine.trim()}`)
      .join('\n')
  }

  private style(textStyle: TextStyleType, text: string): string {
    return this.colorize ? styleText(textStyle, text, { validateStream: false }) : text
  }
}
