import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { OutboxMessageEntity } from '../domain/outbox-message.entity.js'
import { OutboxStatusEnum } from '../domain/outbox-status.enum.js'

@Entity('integration_outbox')
@Index('idx_integration_outbox_idempotency_key', ['idempotencyKey'], { unique: true })
@Index('idx_integration_outbox_status_next_attempt_at', ['status', 'nextAttemptAt'])
export class OutboxMessageOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'text', name: 'target' })
  target: string

  @Column({ type: 'text', name: 'operation' })
  operation: string

  @Column({ type: 'text', name: 'idempotency_key' })
  idempotencyKey: string

  @Column({ type: 'jsonb', name: 'payload', default: {} })
  payload: Record<string, unknown>

  @Column({ type: 'enum', enum: OutboxStatusEnum, name: 'status' })
  status: OutboxStatusEnum

  @Column({ type: 'integer', name: 'attempts', default: 0 })
  attempts: number

  @Column({ type: 'timestamptz', name: 'next_attempt_at' })
  nextAttemptAt: Date

  @Column({ type: 'text', name: 'last_error', nullable: true })
  lastError: string | null

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'processed_at', nullable: true })
  processedAt: Date | null

  static fromModel(outboxMessageEntity: OutboxMessageEntity): OutboxMessageOrmEntity {
    const outboxMessageProps = outboxMessageEntity.toProps()
    const outboxMessageOrmEntity = new OutboxMessageOrmEntity()
    outboxMessageOrmEntity.id = outboxMessageProps.id
    outboxMessageOrmEntity.target = outboxMessageProps.target
    outboxMessageOrmEntity.operation = outboxMessageProps.operation
    outboxMessageOrmEntity.idempotencyKey = outboxMessageProps.idempotencyKey
    outboxMessageOrmEntity.payload = outboxMessageProps.payload
    outboxMessageOrmEntity.status = outboxMessageProps.status
    outboxMessageOrmEntity.attempts = outboxMessageProps.attempts
    outboxMessageOrmEntity.nextAttemptAt = outboxMessageProps.nextAttemptAt
    outboxMessageOrmEntity.lastError = outboxMessageProps.lastError ?? null
    outboxMessageOrmEntity.createdAt = outboxMessageProps.createdAt
    outboxMessageOrmEntity.processedAt = outboxMessageProps.processedAt ?? null
    return outboxMessageOrmEntity
  }

  toModel(): OutboxMessageEntity {
    return OutboxMessageEntity.restore({
      id: this.id,
      target: this.target,
      operation: this.operation,
      idempotencyKey: this.idempotencyKey,
      payload: this.payload,
      status: this.status,
      attempts: this.attempts,
      nextAttemptAt: this.nextAttemptAt,
      lastError: this.lastError ?? undefined,
      createdAt: this.createdAt,
      processedAt: this.processedAt ?? undefined,
    })
  }
}
