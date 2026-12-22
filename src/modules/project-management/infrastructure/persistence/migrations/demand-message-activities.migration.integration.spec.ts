import { DataSource } from 'typeorm'
import { CreateProjectManagement2026122000000 } from './2026122000000-CreateProjectManagement.js'
import { DemandMessageActivities2026122200001 } from './2026122200001-DemandMessageActivities.js'

// Só roda com um Postgres descartável: TEST_DATABASE_URL=postgres://... npx vitest run <este arquivo>.
describe.skipIf(!process.env.TEST_DATABASE_URL)('DemandMessageActivities migration (Postgres)', () => {
  let dataSource: DataSource

  beforeAll(async () => {
    dataSource = await new DataSource({ type: 'postgres', url: process.env.TEST_DATABASE_URL }).initialize()
    await new CreateProjectManagement2026122000000().up(dataSource.createQueryRunner())
  })
  afterAll(async () => dataSource?.destroy())

  it('should add the new activity types and stay idempotent when it runs again', async () => {
    const migration = new DemandMessageActivities2026122200001()
    await migration.up(dataSource.createQueryRunner())
    await migration.up(dataSource.createQueryRunner())
    const rows: { value: string }[] = await dataSource.query('SELECT unnest(enum_range(NULL::task_activity_type_enum))::text AS value')
    expect(rows.map((row) => row.value)).toEqual(expect.arrayContaining(['created', 'note_added', 'change_requested', 'restriction_added']))
  })
})
