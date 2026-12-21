import { DomainException } from '../../domain/exceptions/domain.exception.js'

const SENSITIVE_KEYS = new Set([
  'prompt',
  'systemprompt',
  'messages',
  'content',
  'text',
  'body',
  'output',
  'structuredoutput',
  'authorization',
  'cookie',
  'apikey',
  'accesstoken',
  'token',
  'password',
  'secret',
])
const REDACTED = '[REDACTED]'
const MAX_DEPTH = 5
const MAX_STRING_LENGTH = 1000

export type SerializedErrorType = {
  name: string
  message: string
  identifier?: string
  description?: string
  status?: number
  stack?: string
}

export class LogSanitizer {
  static redact(value: unknown, depth = 0): unknown {
    if (depth > MAX_DEPTH) {
      return '[TRUNCATED]'
    }
    if (typeof value === 'string') {
      return value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}…` : value
    }
    if (value instanceof Error) {
      return LogSanitizer.serializeError(value)
    }
    if (Array.isArray(value)) {
      return value.map((item) => LogSanitizer.redact(item, depth + 1))
    }
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([key, fieldValue]) => [key, SENSITIVE_KEYS.has(key.toLowerCase()) ? REDACTED : LogSanitizer.redact(fieldValue, depth + 1)]),
      )
    }
    return value
  }

  static serializeError(error: unknown): SerializedErrorType {
    if (error instanceof DomainException) {
      return { name: error.name, message: error.detail, identifier: error.identifier, description: error.description, status: error.status }
    }
    if (error instanceof Error) {
      return { name: error.name, message: error.message, stack: error.stack }
    }
    return { name: 'UnknownError', message: typeof error === 'string' ? error : JSON.stringify(error) }
  }
}
