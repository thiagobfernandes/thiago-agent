import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { StudioReadTypeormRepository } from './studio-read.typeorm.repository.js'
import { APPROVALS_SQL, BLOCKED_TASKS_SQL, RUNS_SQL, TASK_BY_CODE_SQL, TASK_DECISIONS_SQL } from './studio.sql.js'

function buildRepository(rowsBySql: Map<string, unknown[]>): StudioReadTypeormRepository {
  const manager = { query: vi.fn(async (sql: string) => rowsBySql.get(sql) ?? []) }
  return new StudioReadTypeormRepository({ manager } as unknown as TransactionalManager)
}

describe('StudioReadTypeormRepository', () => {
  it('should return undefined when no task has the code', async () => {
    const studioReadRepository = buildRepository(new Map([[TASK_BY_CODE_SQL, []]]))

    await expect(studioReadRepository.findTaskByCode('NOUS-999')).resolves.toBeUndefined()
  })

  it('should keep an unknown cost unknown when the run has no recorded cost', async () => {
    const run = { id: 'r1', agent_id: 'developer', agent_role: 'developer', provider: 'codex', status: 'COMPLETED', started_at: new Date(), cost_usd: null }
    const studioReadRepository = buildRepository(new Map([[RUNS_SQL, [run]]]))

    const [studioAgentRun] = await studioReadRepository.findAgentRuns({ limit: 10 })

    expect(studioAgentRun.costUsd).toBeUndefined()
  })

  it('should map pending decisions, plans waiting for approval and blocked tasks when the inbox is read', async () => {
    const decision = {
      id: 'd1',
      task_code: 'CTX-014',
      task_title: 'Imagem',
      project_slug: 'contexty',
      question_version: 2,
      question: 'Pode?',
      options: ['sim', 3],
      status: 'pending',
      created_at: new Date(),
    }
    const approval = {
      code: 'NOUS-070',
      title: 'Plano',
      project_slug: 'nous',
      project_name: 'NOUS',
      tasks: 3,
      revision: 2,
      plan_text: 'passos',
      updated_at: new Date(),
    }
    const studioReadRepository = buildRepository(
      new Map<string, unknown[]>([
        [TASK_DECISIONS_SQL, [decision]],
        [APPROVALS_SQL, [approval]],
        [BLOCKED_TASKS_SQL, []],
      ]),
    )

    const studioInbox = await studioReadRepository.findInbox()

    expect(studioInbox.decisions[0]).toMatchObject({ taskCode: 'CTX-014', options: ['sim'], response: undefined })
    expect(studioInbox.approvals[0]).toMatchObject({ code: 'NOUS-070', tasks: 3, plan: { revision: 2, planText: 'passos' } })
    expect(studioInbox.blocked).toEqual([])
  })
})
