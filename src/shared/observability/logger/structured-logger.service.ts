import { Injectable, LoggerService } from '@nestjs/common'
import { createEnvironment } from '../../infrastructure/configuration/environment.configuration.js'
import { CorrelationContext } from '../context/correlation-context.js'
import { ObservabilityEnvironmentSchema } from '../observability-environment.schema.js'
import { LogColorModeEnum } from './log-color-mode.enum.js'
import { LogEventEnum } from './log-event.enum.js'
import { LOG_LEVEL_PRIORITY, LogLevelEnum } from './log-level.enum.js'
import { LogLineFormatter, LogLineType } from './log-line.formatter.js'
import { LogSanitizer } from './log-sanitizer.js'

type LogStreamType = NodeJS.WriteStream

const CORRELATION_FIELD_ORDER = ['requestId', 'jobId', 'taskId', 'executionId', 'sessionId', 'agentId', 'agentRole'] as const

@Injectable()
export class StructuredLoggerService implements LoggerService {
  private readonly environment = createEnvironment(ObservabilityEnvironmentSchema)
  private readonly minimumPriority = LOG_LEVEL_PRIORITY[this.environment.LOG_LEVEL]

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.write(LogLevelEnum.INFO, message, optionalParams)
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.write(LogLevelEnum.WARN, message, optionalParams)
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    this.write(LogLevelEnum.ERROR, message, optionalParams)
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.write(LogLevelEnum.FATAL, message, optionalParams)
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.write(LogLevelEnum.DEBUG, message, optionalParams)
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.write(LogLevelEnum.VERBOSE, message, optionalParams)
  }

  private write(logLevel: LogLevelEnum, message: unknown, optionalParams: unknown[]): void {
    if (LOG_LEVEL_PRIORITY[logLevel] < this.minimumPriority) {
      return
    }
    const stream = LOG_LEVEL_PRIORITY[logLevel] >= LOG_LEVEL_PRIORITY[LogLevelEnum.ERROR] ? process.stderr : process.stdout
    const logLineFormatter = new LogLineFormatter(this.isColorEnabled(stream))
    stream.write(`${logLineFormatter.format(this.buildLogLine(logLevel, message, optionalParams))}\n`)
  }

  private isColorEnabled(stream: LogStreamType): boolean {
    if (this.environment.LOG_COLORS === LogColorModeEnum.AUTO) {
      return Boolean(stream.isTTY)
    }
    return this.environment.LOG_COLORS === LogColorModeEnum.ALWAYS
  }

  private buildLogLine(logLevel: LogLevelEnum, message: unknown, optionalParams: unknown[]): LogLineType {
    const { context, stack } = this.extractOptionalParams(optionalParams)
    const { event, message: text, error, ...fields } = this.normalizeMessage(message)
    return {
      timestamp: new Date(),
      logLevel,
      context,
      message: this.buildMessageText(event, text),
      fields: { ...this.buildCorrelationFields(), ...(LogSanitizer.redact(fields) as Record<string, unknown>) },
      error: this.buildError(error, stack, text),
    }
  }

  private buildCorrelationFields(): Record<string, string | undefined> {
    const correlationContext = CorrelationContext.get()
    return Object.fromEntries(CORRELATION_FIELD_ORDER.map((correlationField) => [correlationField, correlationContext[correlationField]]))
  }

  private buildMessageText(event: unknown, text: unknown): string {
    if (typeof text === 'string' && text) {
      return text
    }
    return typeof event === 'string' ? event : LogEventEnum.APPLICATION_LOG
  }

  private buildError(error: unknown, stack: string | undefined, text: unknown): LogLineType['error'] {
    if (error !== undefined) {
      return LogSanitizer.serializeError(error)
    }
    return stack ? { name: 'Error', message: typeof text === 'string' ? text : '', stack } : undefined
  }

  private normalizeMessage(message: unknown): Record<string, unknown> {
    if (message instanceof Error) {
      return { message: message.message, error: message }
    }
    if (message && typeof message === 'object') {
      return { ...message }
    }
    return { message: String(message) }
  }

  /** Convenção do Nest: último parâmetro string = contexto; em error(), um parâmetro anterior string = stack. */
  private extractOptionalParams(optionalParams: unknown[]): { context?: string; stack?: string } {
    const stringParams = optionalParams.filter((optionalParam): optionalParam is string => typeof optionalParam === 'string')
    if (stringParams.length === 0) {
      return {}
    }
    const context = stringParams[stringParams.length - 1]
    const stack = stringParams.length > 1 ? stringParams[0] : undefined
    return { context, stack }
  }
}
