import { DataSource } from 'typeorm'
import type { TransactionalManager } from '../../infrastructure/database/transactions/transactional-manager.js'
import { OutboxMessageEntity } from '../domain/outbox-message.entity.js'
import { OutboxMessageOrmEntity } from './outbox-message.orm-entity.js'
import { OutboxTypeormRepository } from './outbox.typeorm.repository.js'

// Só roda com um Postgres descartável: TEST_DATABASE_URL=postgres://... npx vitest run <este arquivo>.
describe.skipIf(!process.env.TEST_DATABASE_URL)('OutboxTypeormRepository.findLatestByKeyPrefix (Postgres)', () => {
  let dataSource: DataSource
  let outboxRepository: OutboxTypeormRepository
  const enqueueAt = async (idempotencyKey: string, createdAt: Date) => {
    const outboxMessageEntity = OutboxMessageEntity.create({ target: 'trello', operation: 'card-sync', idempotencyKey, payload: {} })
    await outboxRepository.enqueue(OutboxMessageEntity.restore({ ...outboxMessageEntity.toProps(), createdAt }))
  }

  beforeAll(async () => {
    dataSource = await new DataSource({
      type: 'postgres',
      url: process.env.TEST_DATABASE_URL,
      entities: [OutboxMessageOrmEntity],
      synchronize: true,
    }).initialize()
    outboxRepository = new OutboxTypeormRepository({ manager: dataSource.manager } as unknown as TransactionalManager)
  })
  afterAll(async () => dataSource?.destroy())

  it('should return the newest delivery of any version for the key prefix', async () => {
    const taskId = crypto.randomUUID()
    await enqueueAt(`trello:card-sync:${taskId}:1`, new Date('2026-12-22T10:00:00Z'))
    await enqueueAt(`trello:card-sync:${taskId}:2`, new Date('2026-12-22T11:00:00Z'))
    const outboxMessageEntity = await outboxRepository.findLatestByKeyPrefix(`trello:card-sync:${taskId}:`)
    expect(outboxMessageEntity?.toProps().idempotencyKey).toBe(`trello:card-sync:${taskId}:2`)
  })

  it('should treat LIKE wildcards in the prefix as plain text', async () => {
    await enqueueAt('trello:card-sync:abc:1', new Date())
    expect(await outboxRepository.findLatestByKeyPrefix('trello:card-sync:%')).toBeUndefined()
    expect(await outboxRepository.findLatestByKeyPrefix('trello:card_sync:abc:')).toBeUndefined()
  })
})
