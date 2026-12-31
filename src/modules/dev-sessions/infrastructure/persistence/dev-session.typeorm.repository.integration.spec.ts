import { DataSource } from 'typeorm'
import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { DevSessions2026123100000 } from '../../../project-management/infrastructure/persistence/migrations/2026123100000-DevSessions.js'
import { DevSessionStatusEnum } from '../../domain/enums/dev-session-status.enum.js'
import type { DevSessionType } from '../../domain/types/dev-session.type.js'
import { DevSessionOrmEntity } from './dev-session.orm-entity.js'
import { DevSessionTypeormRepository } from './dev-session.typeorm.repository.js'

// Só roda com um Postgres descartável: TEST_DATABASE_URL=postgres://... npx vitest run <este arquivo>.
describe.skipIf(!process.env.TEST_DATABASE_URL)('dev sessions (Postgres, tabela criada pela migration)', () => {
  let dataSource: DataSource
  let repository: DevSessionTypeormRepository

  beforeAll(async () => {
    dataSource = await new DataSource({ type: 'postgres', url: process.env.TEST_DATABASE_URL, entities: [DevSessionOrmEntity] }).initialize()
    await dataSource.query('DROP TABLE IF EXISTS dev_sessions')
    const migration = new DevSessions2026123100000()
    await migration.up(dataSource.createQueryRunner())
    await migration.up(dataSource.createQueryRunner())
    repository = new DevSessionTypeormRepository({ manager: dataSource.manager } as unknown as TransactionalManager)
  })
  afterAll(async () => dataSource?.destroy())

  const build = (projectSlug: string): DevSessionType => ({
    id: crypto.randomUUID(),
    ownerId: 'owner',
    projectSlug,
    projectName: projectSlug,
    account: AgentAccountEnum.PERSONAL,
    workspacePath: '/x',
    status: DevSessionStatusEnum.OPEN,
    running: false,
    handledMessageIds: ['m1'],
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  it('needs no schema change after the migration, so synchronize and migrations agree', async () => {
    expect((await dataSource.driver.createSchemaBuilder().log()).upQueries.map(({ query }) => query)).toEqual([])
  })

  it('finds the open session even when a closed one was written later', async () => {
    const first = build('contexty')
    const second = build('nous')
    await repository.create(first)
    await repository.create(second)
    await repository.update(first.id, { status: DevSessionStatusEnum.CLOSED, claudeSessionId: 'c1', handledMessageIds: ['m1', 'm2'] })

    expect((await repository.findLatest('owner'))?.id).toBe(second.id)
    expect(await repository.findLatest('owner', 'contexty')).toMatchObject({ claudeSessionId: 'c1', handledMessageIds: ['m1', 'm2'], branch: undefined })
    expect(await repository.findLatest('other')).toBeUndefined()
  })
})
