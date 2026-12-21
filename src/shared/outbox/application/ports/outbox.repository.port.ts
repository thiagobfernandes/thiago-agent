import { OutboxMessageEntity } from '../../domain/outbox-message.entity.js'

export abstract class OutboxRepositoryPort {
  // Mesma idempotencyKey = mesma entrega: a segunda inserção é ignorada.
  abstract enqueue(outboxMessageEntity: OutboxMessageEntity): Promise<void>
  abstract findDue(now: Date, limit: number): Promise<OutboxMessageEntity[]>
  abstract save(outboxMessageEntity: OutboxMessageEntity): Promise<void>
}
