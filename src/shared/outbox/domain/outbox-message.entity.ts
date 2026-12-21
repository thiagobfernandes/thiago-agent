import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../domain/entities/base.entity.js'
import { OutboxStatusEnum } from './outbox-status.enum.js'

export type OutboxMessagePropsType = {
  id: string
  target: string
  operation: string
  idempotencyKey: string
  payload: Record<string, unknown>
  status: OutboxStatusEnum
  attempts: number
  nextAttemptAt: Date
  lastError?: string
  createdAt: Date
  processedAt?: Date
}

export type CreateOutboxMessagePropsType = Pick<OutboxMessagePropsType, 'target' | 'operation' | 'idempotencyKey' | 'payload'>

const BASE_RETRY_DELAY_MS = 5_000
const MAX_RETRY_DELAY_MS = 15 * 60_000
const MAX_ERROR_LENGTH = 500

export class OutboxMessageEntity extends BaseEntity<OutboxMessagePropsType> {
  private constructor(outboxMessageProps: OutboxMessagePropsType) {
    super(outboxMessageProps)
  }

  static create(createOutboxMessageProps: CreateOutboxMessagePropsType): OutboxMessageEntity {
    const now = new Date()
    return new OutboxMessageEntity({ ...createOutboxMessageProps, id: randomUUID(), status: OutboxStatusEnum.PENDING, attempts: 0, nextAttemptAt: now, createdAt: now })
  }

  static restore(outboxMessageProps: OutboxMessagePropsType): OutboxMessageEntity {
    return new OutboxMessageEntity({ ...outboxMessageProps })
  }

  get target(): string {
    return this.props.target
  }

  get operation(): string {
    return this.props.operation
  }

  get payload(): Record<string, unknown> {
    return this.props.payload
  }

  get status(): OutboxStatusEnum {
    return this.props.status
  }

  get attempts(): number {
    return this.props.attempts
  }

  get nextAttemptAt(): Date {
    return this.props.nextAttemptAt
  }

  get lastError(): string | undefined {
    return this.props.lastError
  }

  markDone(): void {
    this.finish(OutboxStatusEnum.DONE)
  }

  markSkipped(reason: string): void {
    this.props.lastError = reason.slice(0, MAX_ERROR_LENGTH)
    this.finish(OutboxStatusEnum.SKIPPED)
  }

  // Backoff exponencial: um serviço fora do ar não recebe uma enxurrada de tentativas.
  registerFailure(errorMessage: string, maxAttempts: number, now: Date = new Date()): void {
    this.props.attempts += 1
    this.props.lastError = errorMessage.slice(0, MAX_ERROR_LENGTH)
    if (this.props.attempts >= maxAttempts) {
      this.finish(OutboxStatusEnum.FAILED)
      return
    }
    const retryDelayMs = Math.min(BASE_RETRY_DELAY_MS * 2 ** (this.props.attempts - 1), MAX_RETRY_DELAY_MS)
    this.props.nextAttemptAt = new Date(now.getTime() + retryDelayMs)
  }

  private finish(status: OutboxStatusEnum): void {
    this.props.status = status
    this.props.processedAt = new Date()
  }
}
