import { DataSource } from 'typeorm'
import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { MemoryFactKindEnum } from '../../domain/enums/memory-fact-kind.enum.js'
import { MemoryFactRecordResultEnum } from '../../domain/types/memory-fact.type.js'
import { ConversationSummaryOrmEntity } from './conversation-summary.orm-entity.js'
import { ConversationSummaryTypeormRepository } from './conversation-summary.typeorm.repository.js'
import { MemoryFactOrmEntity } from './memory-fact.orm-entity.js'
import { MemoryFactTypeormRepository } from './memory-fact.typeorm.repository.js'
import { MemoryTombstoneOrmEntity } from './memory-tombstone.orm-entity.js'
import { MemoryTombstoneTypeormRepository } from './memory-tombstone.typeorm.repository.js'
import { MemoryTombstoneKindEnum } from '../../domain/enums/memory-tombstone-kind.enum.js'

// Só roda com um Postgres descartável: TEST_DATABASE_URL=postgres://... npx vitest run <este arquivo>.
describe.skipIf(!process.env.TEST_DATABASE_URL)('Memória de projeto (Postgres)', () => {
  let dataSource: DataSource
  let memoryFactRepository: MemoryFactTypeormRepository
  let conversationSummaryRepository: ConversationSummaryTypeormRepository
  let memoryTombstoneRepository: MemoryTombstoneTypeormRepository
  const buildFact = (ownerId: string, statement: string, kind = MemoryFactKindEnum.DECISION) => ({
    ownerId,
    account: MemoryAccountEnum.WORK,
    scope: 'project:orbita',
    subject: 'orbita: banco',
    statement,
    kind,
    source: 'whatsapp:' + crypto.randomUUID(),
    recordedAt: new Date(),
  })
  const buildSummary = (conversationId: string, toMessageId: string) => {
    const at = new Date()
    return {
      id: crypto.randomUUID(),
      conversationId,
      ownerId: 'owner',
      account: MemoryAccountEnum.PERSONAL,
      scope: 'global',
      fromMessageId: crypto.randomUUID(),
      toMessageId,
      fromMessageAt: at,
      toMessageAt: at,
      messageCount: 10,
      summary: 'Resumo.',
      processedAt: at,
    }
  }

  beforeAll(async () => {
    dataSource = await new DataSource({
      type: 'postgres',
      url: process.env.TEST_DATABASE_URL,
      entities: [MemoryFactOrmEntity, ConversationSummaryOrmEntity, MemoryTombstoneOrmEntity],
      synchronize: true,
    }).initialize()
    const transactionalManager = { manager: dataSource.manager } as unknown as TransactionalManager
    memoryFactRepository = new MemoryFactTypeormRepository(transactionalManager)
    conversationSummaryRepository = new ConversationSummaryTypeormRepository(transactionalManager)
    memoryTombstoneRepository = new MemoryTombstoneTypeormRepository(transactionalManager)
  })
  afterAll(async () => dataSource?.destroy())

  // Em produção a gravação roda dentro do UnitOfWork; a trava da linha vigente exige transação aberta.
  const record = (fact: ReturnType<typeof buildFact>) =>
    dataSource.transaction((manager) => new MemoryFactTypeormRepository({ manager } as unknown as TransactionalManager).record(fact))

  it('should supersede the decision of the same subject, ignore the repeated one and keep the hypothesis out', async () => {
    const ownerId = crypto.randomUUID()
    expect(await record(buildFact(ownerId, 'Usar MySQL'))).toBe(MemoryFactRecordResultEnum.RECORDED)
    expect(await record(buildFact(ownerId, 'Usar Postgres'))).toBe(MemoryFactRecordResultEnum.RECORDED)
    expect(await record(buildFact(ownerId, 'usar postgres'))).toBe(MemoryFactRecordResultEnum.UNCHANGED)
    expect(await record(buildFact(ownerId, 'Talvez SQLite', MemoryFactKindEnum.HYPOTHESIS))).toBe(MemoryFactRecordResultEnum.IGNORED)
    const active = await memoryFactRepository.findActive(ownerId, MemoryAccountEnum.WORK, 'project:orbita', new Date(), 8)
    expect(active.map((memoryFact) => memoryFact.statement)).toEqual(['Usar Postgres'])
    expect(await memoryFactRepository.findActive(ownerId, MemoryAccountEnum.PERSONAL, 'project:orbita', new Date(), 8)).toEqual([])
  })

  it('should record each summary interval once, even when two processes save it at the same time (M05)', async () => {
    const conversationId = crypto.randomUUID()
    const toMessageId = crypto.randomUUID()
    const saved = await Promise.all([
      conversationSummaryRepository.saveBatch([buildSummary(conversationId, toMessageId)]),
      conversationSummaryRepository.saveBatch([buildSummary(conversationId, toMessageId)]),
    ])
    expect(saved.flat()).toHaveLength(1)
    expect(await conversationSummaryRepository.findMarker(conversationId)).toMatchObject({ toMessageId })
    expect(await conversationSummaryRepository.findLatest(conversationId, MemoryAccountEnum.PERSONAL, 'global')).toMatchObject({ summary: 'Resumo.' })
    expect(await conversationSummaryRepository.findLatest(conversationId, MemoryAccountEnum.WORK, 'global')).toBeUndefined()
  })

  it('should delete every version of a subject, clear the covering summaries and keep tombstones idempotent (M07)', async () => {
    const ownerId = crypto.randomUUID()
    await record(buildFact(ownerId, 'Usar MySQL'))
    await record(buildFact(ownerId, 'Usar Postgres'))
    expect(await memoryFactRepository.deleteSubject(ownerId, MemoryAccountEnum.WORK, 'project:orbita', 'orbita: banco')).toHaveLength(2)
    expect(await memoryFactRepository.findActive(ownerId, MemoryAccountEnum.WORK, 'project:orbita', new Date(), 8)).toEqual([])

    const conversationId = crypto.randomUUID()
    const covering = { ...buildSummary(conversationId, crypto.randomUUID()), ownerId }
    const other = {
      ...buildSummary(conversationId, crypto.randomUUID()),
      ownerId,
      fromMessageAt: new Date(Date.now() + 3_600_000),
      toMessageAt: new Date(Date.now() + 3_600_000),
    }
    await conversationSummaryRepository.saveBatch([covering, other])
    const cleared = await conversationSummaryRepository.clear(ownerId, MemoryAccountEnum.PERSONAL, 'global', { ids: [], moments: [covering.fromMessageAt] })
    expect(cleared).toBe(1)
    expect(await conversationSummaryRepository.clear(ownerId, MemoryAccountEnum.PERSONAL, 'global', { ids: [other.id], moments: [] })).toBe(1)
    expect(await conversationSummaryRepository.findLatest(conversationId, MemoryAccountEnum.PERSONAL, 'global')).toBeUndefined()
    expect(await conversationSummaryRepository.findMarker(conversationId)).toBeDefined()

    const tombstone = { ownerId, kind: MemoryTombstoneKindEnum.MESSAGE, fingerprint: 'message-1', forgottenAt: new Date() }
    await memoryTombstoneRepository.save([tombstone])
    await memoryTombstoneRepository.save([tombstone])
    expect(await memoryTombstoneRepository.findFingerprints(ownerId, MemoryTombstoneKindEnum.MESSAGE, ['message-1', 'message-2'])).toEqual(['message-1'])
    expect(await memoryTombstoneRepository.findFingerprints(crypto.randomUUID(), MemoryTombstoneKindEnum.MESSAGE, ['message-1'])).toEqual([])
  })
})
