import { DataSource } from 'typeorm'
import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'
import { InboundEventStatusEnum } from '../../domain/enums/inbound-event-status.enum.js'
import { InboundEventOrmEntity } from './inbound-event.orm-entity.js'
import { InboundEventTypeormRepository } from './inbound-event.typeorm.repository.js'

// Só roda com um Postgres descartável: TEST_DATABASE_URL=postgres://... npx vitest run <este arquivo>.
describe.skipIf(!process.env.TEST_DATABASE_URL)('InboundEventTypeormRepository (Postgres)', () => {
  let dataSource: DataSource
  let inboundEventRepository: InboundEventTypeormRepository
  const buildKey = () => ({ channel: ConversationChannelEnum.WHATSAPP, requesterId: 'chat-1', eventId: crypto.randomUUID() })

  beforeAll(async () => {
    dataSource = await new DataSource({
      type: 'postgres',
      url: process.env.TEST_DATABASE_URL,
      entities: [InboundEventOrmEntity],
      synchronize: true,
    }).initialize()
    inboundEventRepository = new InboundEventTypeormRepository({ manager: dataSource.manager } as unknown as TransactionalManager)
  })
  afterAll(async () => dataSource?.destroy())

  it('should let exactly one of many concurrent claims win', async () => {
    const inboundEventKey = buildKey()
    const claims = await Promise.all(Array.from({ length: 8 }, (_, index) => inboundEventRepository.claim(inboundEventKey, 'process-' + index)))
    expect(claims.filter(Boolean)).toHaveLength(1)
  })

  it('should take over only a failed event, another process claim or an expired lease, and only once', async () => {
    const inboundEventKey = buildKey()
    await inboundEventRepository.claim(inboundEventKey, 'process-a')
    expect(await inboundEventRepository.takeOver(inboundEventKey, 'process-a', new Date(Date.now() - 60_000))).toBe(false)
    const takeOvers = await Promise.all([
      inboundEventRepository.takeOver(inboundEventKey, 'process-b', new Date(Date.now() - 60_000)),
      inboundEventRepository.takeOver(inboundEventKey, 'process-b', new Date(Date.now() - 60_000)),
    ])
    expect(takeOvers.filter(Boolean)).toHaveLength(1)
    expect(await inboundEventRepository.takeOver(inboundEventKey, 'process-b', new Date(Date.now() + 60_000))).toBe(true)
  })

  it('should keep the reply state through release and confirm the delivery', async () => {
    const inboundEventKey = buildKey()
    await inboundEventRepository.claim(inboundEventKey, 'process-a')
    await inboundEventRepository.recordRequest(inboundEventKey, crypto.randomUUID())
    const replyMessageId = crypto.randomUUID()
    await inboundEventRepository.recordReply(inboundEventKey, replyMessageId)
    await inboundEventRepository.release(inboundEventKey)
    expect(await inboundEventRepository.findOne(inboundEventKey)).toMatchObject({ status: InboundEventStatusEnum.REPLIED, replyMessageId })
    expect(await inboundEventRepository.takeOver(inboundEventKey, 'process-b', new Date())).toBe(false)
    await inboundEventRepository.markSent(inboundEventKey)
    expect((await inboundEventRepository.findOne(inboundEventKey))?.status).toBe(InboundEventStatusEnum.SENT)
  })

  it('should release a processing event so another delivery can take it over', async () => {
    const inboundEventKey = buildKey()
    await inboundEventRepository.claim(inboundEventKey, 'process-a')
    await inboundEventRepository.release(inboundEventKey)
    expect((await inboundEventRepository.findOne(inboundEventKey))?.status).toBe(InboundEventStatusEnum.FAILED)
    expect(await inboundEventRepository.takeOver(inboundEventKey, 'process-a', new Date(0))).toBe(true)
  })
})
