import { OutboxMessageEntity } from '../../domain/outbox-message.entity.js'

export abstract class OutboxRepositoryPort {
  // Mesma idempotencyKey = mesma entrega: a segunda inserção é ignorada.
  abstract enqueue(outboxMessageEntity: OutboxMessageEntity): Promise<void>
  abstract findDue(now: Date, limit: number): Promise<OutboxMessageEntity[]>
  abstract save(outboxMessageEntity: OutboxMessageEntity): Promise<void>
  // Entrega mais recente cuja chave começa com o prefixo (ex: todas as versões da sincronização de um cartão).
  abstract findLatestByKeyPrefix(keyPrefix: string): Promise<OutboxMessageEntity | undefined>
}
