import { DataSource } from 'typeorm'
import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { PlanRevisionReasonEnum } from '../../domain/enums/plan-revision-reason.enum.js'
import type { CreatePlanRevisionType } from '../../domain/types/plan-revision.type.js'
import { PlanRevisions2026122200000 } from './migrations/2026122200000-PlanRevisions.js'
import { PlanRevisionOrmEntity } from './plan-revision.orm-entity.js'
import { PlanRevisionTypeormRepository } from './plan-revision.typeorm.repository.js'

// Só roda com um Postgres descartável: TEST_DATABASE_URL=postgres://... npx vitest run <este arquivo>.
describe.skipIf(!process.env.TEST_DATABASE_URL)('PlanRevisionTypeormRepository (Postgres)', () => {
  let dataSource: DataSource
  let planRevisionRepository: PlanRevisionTypeormRepository
  const buildRevision = (demandId: string, requesterId: string, shownAt = new Date()): CreatePlanRevisionType => ({
    demandId,
    projectId: crypto.randomUUID(),
    requesterId,
    author: 'project_manager',
    reason: PlanRevisionReasonEnum.NEW_REQUEST,
    operation: 'development',
    repositories: ['orbita-api'],
    acceptanceCriteria: ['filtro funciona'],
    planText: 'Plano ORB-1',
    details: { outOfScope: ['front-end'], assumptions: [], risks: [], complexity: 'medium', estimatedCostUsd: null },
    shownAt,
  })

  beforeAll(async () => {
    dataSource = await new DataSource({ type: 'postgres', url: process.env.TEST_DATABASE_URL, entities: [PlanRevisionOrmEntity] }).initialize()
    // A migração é o caminho de produção com DB_SYNCHRONIZE=false: o teste usa ela, não o synchronize.
    await new PlanRevisions2026122200000().up(dataSource.createQueryRunner())
    planRevisionRepository = new PlanRevisionTypeormRepository({ manager: dataSource.manager } as unknown as TransactionalManager)
  })
  afterAll(async () => dataSource?.destroy())

  it('should number revisions per demand and keep every one of them', async () => {
    const demandId = crypto.randomUUID()
    await planRevisionRepository.append(buildRevision(demandId, 'chat-1'))
    const second = await planRevisionRepository.append({ ...buildRevision(demandId, 'chat-1'), reason: PlanRevisionReasonEnum.OWNER_COMPLEMENT })
    expect(second.revision).toBe(2)
    expect(await planRevisionRepository.findLatestByDemand(demandId)).toMatchObject({
      revision: 2,
      reason: 'owner_complement',
      repositories: ['orbita-api'],
      details: { outOfScope: ['front-end'], estimatedCostUsd: null },
    })
  })

  it('should refuse a duplicated revision number for the same demand', async () => {
    const demandId = crypto.randomUUID()
    const first = await planRevisionRepository.append(buildRevision(demandId, 'chat-1'))
    const duplicate = PlanRevisionOrmEntity.fromModel({ ...first, id: crypto.randomUUID() })
    await expect(dataSource.manager.getRepository(PlanRevisionOrmEntity).insert(duplicate)).rejects.toThrow()
  })

  it('should list the requester revisions newest first and mark the approval', async () => {
    const requesterId = 'chat-' + crypto.randomUUID()
    const older = await planRevisionRepository.append(buildRevision(crypto.randomUUID(), requesterId, new Date(Date.now() - 60_000)))
    const newer = await planRevisionRepository.append(buildRevision(crypto.randomUUID(), requesterId))
    await planRevisionRepository.markApproved(older.id, { approvedAt: new Date(), approvalEventId: 'event-1', approvalMethod: 'code' })
    const planRevisions = await planRevisionRepository.findRecentByRequester(requesterId, 10)
    expect(planRevisions.map((planRevision) => planRevision.id)).toEqual([newer.id, older.id])
    expect(planRevisions[1]).toMatchObject({ approvalEventId: 'event-1', approvalMethod: 'code' })
    expect(planRevisions[1].approvedAt).toBeInstanceOf(Date)
  })
})
