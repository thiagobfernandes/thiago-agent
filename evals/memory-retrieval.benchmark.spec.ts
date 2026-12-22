import { readFile } from 'node:fs/promises'
import { DataSource } from 'typeorm'
import type { TransactionalManager } from '../src/shared/infrastructure/database/transactions/transactional-manager.js'
import { MemoryFactInMemoryRepository } from '../src/modules/conversations/infrastructure/persistence/memory-fact.in-memory.repository.js'
import { MemoryFactOrmEntity } from '../src/modules/conversations/infrastructure/persistence/memory-fact.orm-entity.js'
import { MemoryFactTypeormRepository } from '../src/modules/conversations/infrastructure/persistence/memory-fact.typeorm.repository.js'
import type { MemoryFactType } from '../src/modules/conversations/domain/types/memory-fact.type.js'
import {
  buildFactRecords,
  buildTsQuery,
  CONTEXT_FACTS_LIMIT,
  rankByTerms,
  scoreRetrieval,
  summarizeRetrieval,
  SYNTHETIC_OWNER_ID,
  type RetrievalDatasetType,
  type RetrievalQueryType,
} from './memory-retrieval.benchmark.js'

const NOW = new Date('2027-01-01T00:00:00Z')
const loadDataset = async (): Promise<RetrievalDatasetType> => JSON.parse(await readFile('evals/datasets/memory-retrieval.v1.json', 'utf8'))

async function seedInMemory(retrievalDataset: RetrievalDatasetType) {
  const memoryFactRepository = new MemoryFactInMemoryRepository()
  for (const factRecord of buildFactRecords(retrievalDataset)) await memoryFactRepository.record(factRecord)
  return memoryFactRepository
}

// RM-029: mede a recuperação de hoje (fatos vigentes do escopo, os 8 mais recentes) contra uma ordenação por termos, sem serviço novo.
describe('recuperação da memória de projeto (RM-029, dados sintéticos)', () => {
  it('a recuperação atual perde decisões antigas quando o escopo passa de 8 fatos, sem vazar escopo nem devolver versão substituída', async () => {
    const retrievalDataset = await loadDataset()
    const memoryFactRepository = await seedInMemory(retrievalDataset)

    const summary = summarizeRetrieval(
      await scoreRetrieval(retrievalDataset, (retrievalQuery) =>
        memoryFactRepository.findActive(SYNTHETIC_OWNER_ID, retrievalQuery.account, retrievalQuery.scope, NOW, CONTEXT_FACTS_LIMIT),
      ),
    )

    expect(summary).toEqual({ recall: 4 / 7, missed: ['Q04', 'Q05', 'Q06'], stale: 0, leaked: 0 })
  })

  it('ordenar os fatos vigentes por termos recupera as antigas e só perde a paráfrase sem palavra em comum', async () => {
    const retrievalDataset = await loadDataset()
    const memoryFactRepository = await seedInMemory(retrievalDataset)

    const summary = summarizeRetrieval(
      await scoreRetrieval(retrievalDataset, async (retrievalQuery) =>
        rankByTerms(retrievalQuery.text, await memoryFactRepository.findActive(SYNTHETIC_OWNER_ID, retrievalQuery.account, retrievalQuery.scope, NOW, 1000)),
      ),
    )

    expect(summary).toEqual({ recall: 6 / 7, missed: ['Q05'], stale: 0, leaked: 0 })
  })

  it('monta a consulta de texto só com palavras, sem sintaxe vinda da mensagem', () => {
    expect(buildTsQuery("qual a licença do caderno? ') | !x & (")).toBe('licença | caderno')
  })
})

// Mesma medição com a busca textual do próprio Postgres (to_tsvector 'portuguese'), sem extensão nem serviço novo.
describe.skipIf(!process.env.TEST_DATABASE_URL)('recuperação da memória de projeto no Postgres (RM-029)', () => {
  let dataSource: DataSource

  beforeAll(async () => {
    dataSource = await new DataSource({ type: 'postgres', url: process.env.TEST_DATABASE_URL, entities: [MemoryFactOrmEntity], synchronize: true }).initialize()
    await dataSource.query('DELETE FROM memory_facts WHERE owner_id = $1', [SYNTHETIC_OWNER_ID])
    // A gravação trava a linha vigente do assunto: como no UnitOfWork, cada uma roda numa transação.
    for (const factRecord of buildFactRecords(await loadDataset()))
      await dataSource.transaction((manager) => new MemoryFactTypeormRepository({ manager } as unknown as TransactionalManager).record(factRecord))
  })
  afterAll(async () => dataSource?.destroy())

  const findByFullText = async (retrievalQuery: RetrievalQueryType): Promise<MemoryFactType[]> => {
    const rows: { subject: string; statement: string; scope: string; account: string; superseded_at: Date | null }[] = await dataSource.query(
      `SELECT subject, statement, scope, account, superseded_at FROM memory_facts
       WHERE owner_id = $1 AND account = $2 AND scope = $3 AND superseded_at IS NULL AND (valid_until IS NULL OR valid_until > $4)
       ORDER BY ts_rank(to_tsvector('portuguese', subject || ' ' || statement), to_tsquery('portuguese', $5)) DESC, recorded_at DESC
       LIMIT $6`,
      [SYNTHETIC_OWNER_ID, retrievalQuery.account, retrievalQuery.scope, NOW, buildTsQuery(retrievalQuery.text), CONTEXT_FACTS_LIMIT],
    )
    return rows.map((row) => ({ ...row, supersededAt: row.superseded_at ?? undefined }) as unknown as MemoryFactType)
  }

  it('a busca textual do Postgres tem o mesmo resultado da ordenação por termos', async () => {
    const summary = summarizeRetrieval(await scoreRetrieval(await loadDataset(), findByFullText))

    expect(summary).toEqual({ recall: 6 / 7, missed: ['Q05'], stale: 0, leaked: 0 })
  })
})
