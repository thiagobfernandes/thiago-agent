import { DataSource } from 'typeorm'
import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { MachineOperations2026122800000 } from '../../../project-management/infrastructure/persistence/migrations/2026122800000-MachineOperations.js'
import { MachineOperationStatusEnum as Status } from '../../domain/enums/machine-operation-status.enum.js'
import { MachineOperationOrmEntity } from './machine-operation.orm-entity.js'
import { MachineOperationTypeormRepository } from './machine-operation.typeorm.repository.js'

const id = () => crypto.randomUUID()

// Só roda com um Postgres descartável: TEST_DATABASE_URL=postgres://... npx vitest run <este arquivo>.
describe.skipIf(!process.env.TEST_DATABASE_URL)('machine operations (Postgres, tabela criada pela migration)', () => {
  let dataSource: DataSource
  let repository: MachineOperationTypeormRepository

  beforeAll(async () => {
    dataSource = await new DataSource({ type: 'postgres', url: process.env.TEST_DATABASE_URL, entities: [MachineOperationOrmEntity] }).initialize()
    await dataSource.query('DROP TABLE IF EXISTS machine_operations')
    const migration = new MachineOperations2026122800000()
    await migration.up(dataSource.createQueryRunner())
    await migration.up(dataSource.createQueryRunner())
    repository = new MachineOperationTypeormRepository({ manager: dataSource.manager } as unknown as TransactionalManager)
  })
  afterAll(async () => dataSource?.destroy())

  const build = (change = {}) => ({ dedupeKey: id(), requestedBy: 'Developer', reason: 'x', commands: ['git push'], status: Status.AWAITING_OWNER, ...change })

  it('needs no schema change after the migration, so synchronize and migrations agree', async () => {
    expect((await dataSource.driver.createSchemaBuilder().log()).upQueries.map(({ query }) => query)).toEqual([])
  })

  it('claims each request once, even when two deliveries arrive together', async () => {
    const operation = build()
    const claims = await Promise.all([repository.claim(operation), repository.claim(operation), repository.claim(operation)])
    expect(claims.filter(Boolean)).toHaveLength(1)
    expect(await repository.findByDedupeKey(operation.dedupeKey)).toMatchObject({ commands: ['git push'], report: undefined })
  })

  it('spends one approval in one run', async () => {
    const operation = (await repository.claim(build()))!
    const starts = await Promise.all([1, 2, 3].map(() => repository.transition(operation.id, Status.AWAITING_OWNER, Status.RUNNING)))
    expect(starts.filter(Boolean)).toHaveLength(1)
    expect(await repository.transition(operation.id, Status.RUNNING, Status.COMPLETED, 'ok')).toBe(true)
    expect(await repository.findByDedupeKey(operation.dedupeKey)).toMatchObject({ status: Status.COMPLETED, report: 'ok', finishedAt: expect.any(Date) })
  })

  it('finds the latest operation by commands, execution and requester', async () => {
    const projectTaskId = id()
    const executionTaskId = id()
    await repository.claim(build({ projectTaskId, commandsHash: 'h', requesterId: 'owner', status: Status.COMPLETED }))
    await new Promise((resolve) => setTimeout(resolve, 5))
    const latest = await repository.claim(build({ projectTaskId, executionTaskId, commandsHash: 'h', requesterId: 'owner' }))
    expect((await repository.findLatestByCommands(projectTaskId, 'h'))?.id).toBe(latest!.id)
    expect((await repository.findAwaitingByExecution(executionTaskId))?.id).toBe(latest!.id)
    expect((await repository.findLatestByRequester('owner'))?.id).toBe(latest!.id)
    expect(await repository.findLatestByCommands(id(), 'h')).toBeUndefined()
  })
})
