import { DataSource } from 'typeorm'
import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ArgosActionEnum, ArgosVerdictEnum } from '../../../agents/index.js'
import { ArgosSubjectKindEnum } from '../../../argos/index.js'
import { ArgosReviewTypeormRepository } from '../../../argos/infrastructure/persistence/argos-review.typeorm.repository.js'
import { HumanDecisionStatusEnum } from '../../../project-management/domain/enums/human-decision-status.enum.js'
import { HumanDecisionTypeormRepository } from '../../../project-management/infrastructure/persistence/human-decision.typeorm.repository.js'
import { ExecutionRecoveryActionEnum } from '../../domain/enums/execution-recovery-action.enum.js'
import { CostDimensionEnum } from '../../domain/types/execution-health.type.js'
import { ExecutionHealthTypeormRepository } from './execution-health.typeorm.repository.js'

// @ts-expect-error -- import.meta.glob é do Vite, que transforma este teste
const ormEntityModules: Record<string, Record<string, new () => object>> = import.meta.glob('../../../../**/*.orm-entity.ts', { eager: true })

const id = () => crypto.randomUUID()

// Todas as entidades do app, para o banco de teste ter as mesmas tabelas que o synchronize cria.
function findOrmEntities(): (new () => object)[] {
  return Object.values(ormEntityModules).flatMap((ormEntityModule) => Object.values(ormEntityModule).filter((exported) => typeof exported === 'function'))
}

// Só roda com um Postgres descartável: TEST_DATABASE_URL=postgres://... npx vitest run <este arquivo>.
describe.skipIf(!process.env.TEST_DATABASE_URL)('execution health (Postgres)', () => {
  let dataSource: DataSource
  let health: ExecutionHealthTypeormRepository
  let decisions: HumanDecisionTypeormRepository
  let argosReviews: ArgosReviewTypeormRepository
  const ids = { project: id(), task: id(), demand: '', first: id(), second: id() }

  beforeAll(async () => {
    dataSource = await new DataSource({
      type: 'postgres',
      url: process.env.TEST_DATABASE_URL,
      entities: findOrmEntities(),
      synchronize: true,
      dropSchema: true,
    }).initialize()
    const manager = { manager: dataSource.manager } as unknown as TransactionalManager
    health = new ExecutionHealthTypeormRepository(manager)
    decisions = new HumanDecisionTypeormRepository(manager)
    argosReviews = new ArgosReviewTypeormRepository(manager)
    ids.demand = ids.task
    await dataSource.query(
      `INSERT INTO projects (id, name, slug, task_prefix, description, objectives, status, category, priority, account, available_agents, integrations, settings, created_at, updated_at)
       SELECT $1, 'Orbita', 'orbita', 'ORB', '', '[]', (enum_range(NULL::project_status_enum))[1], (enum_range(NULL::project_category_enum))[1], 'medium', 'personal', '[]', '{}', '{}', now(), now()`,
      [ids.project],
    )
    await dataSource.query(
      `INSERT INTO project_tasks (id, project_id, demand_id, code, title, description, type, priority, status, created_by, execution_task_ids, created_at, updated_at)
       SELECT $1, $2, $1, 'ORB-045', 'Registrar decisão', '', (enum_range(NULL::project_task_type_enum))[1], 'medium', 'in_development', 'project_manager', $3::jsonb, now(), now()`,
      [ids.task, ids.project, JSON.stringify([ids.first, ids.second])],
    )
    const insertTask = (taskId: string, status: string, request = 'pedido') =>
      dataSource.query(
        `INSERT INTO tasks (id, request, origin, status, created_at, updated_at) VALUES ($1, $2, 'WHATSAPP', $3, now(), now() - interval '10 minutes')`,
        [taskId, request, status],
      )
    await insertTask(ids.first, 'COMPLETED')
    await insertTask(
      ids.second,
      'QUEUED',
      'x\nA execução anterior desta tarefa parou com uma pergunta ao proprietário: A ou B?\nResposta do proprietário: ' +
        'r'.repeat(1500) +
        '\nSiga com essa resposta. Fim',
    )
  })
  afterAll(async () => dataSource?.destroy())

  const insertAgent = async (values: {
    taskId: string
    role: string
    status: string
    cost: number
    tokens: number
    metadata?: object
    minutesAgo?: number
  }) => {
    const agentId = id()
    await dataSource.query(
      `INSERT INTO agent_executions (id, task_id, agent_id, agent_role, provider, model, status, started_at, duration_ms, input_tokens, estimated_cost_usd, metadata)
       VALUES ($1, $2, $3::text, $3::text::agent_executions_agent_role_enum, (enum_range(NULL::agent_executions_provider_enum))[1], 'm1', $4, now() - make_interval(mins => $5), $6, $7, $8, $9)`,
      [
        agentId,
        values.taskId,
        values.role,
        values.status,
        values.minutesAgo ?? 1,
        values.status === 'RUNNING' ? null : 1000,
        values.tokens,
        values.cost,
        values.metadata ?? {},
      ],
    )
    return agentId
  }

  it('sees only the current execution and detects the truncated legacy answer until a decision exists', async () => {
    const open = await health.findOpenExecutions()
    expect(open).toHaveLength(1)
    expect(open[0]).toMatchObject({
      executionTaskId: ids.second,
      code: 'ORB-045',
      attempt: 2,
      recoveries: 0,
      cardSyncPending: false,
      legacyAnswerTruncated: true,
    })
  })

  it('persists two questions, accepts only the first answer to each and keeps the history', async () => {
    const question = { projectId: ids.project, projectTaskId: ids.task, account: 'personal', requesterId: 'chat', options: [{ key: 'A', label: 'x' }] }
    const first = await decisions.append({ ...question, executionTaskId: ids.first, question: 'Formato?' })
    const claims = await Promise.all(['A', 'B'].map((response) => decisions.claimAnswer(first.id, { response, answeredBy: 'chat' })))
    expect(claims.filter(Boolean)).toHaveLength(1)
    await decisions.linkExecution(first.id, ids.second)
    await decisions.markResumed(ids.second)
    const second = await decisions.append({ ...question, executionTaskId: ids.second, question: 'Local?' })
    expect(second.questionVersion).toBe(2)
    expect(await decisions.findManyByTask(ids.task)).toMatchObject([
      { status: HumanDecisionStatusEnum.RESUMED, resumedExecutionTaskId: ids.second },
      { status: HumanDecisionStatusEnum.PENDING, question: 'Local?' },
    ])
    expect((await decisions.findPending()).map((decision) => decision.id)).toContain(second.id)
    await decisions.supersedePending(ids.task)
    expect(await decisions.claimAnswer(second.id, { response: 'A', answeredBy: 'chat' })).toBe(false)
    expect((await health.findOpenExecutions())[0].legacyAnswerTruncated).toBe(false)
  })

  it('records a recovery once', async () => {
    const recovery = {
      executionTaskId: ids.second,
      projectTaskId: ids.task,
      action: ExecutionRecoveryActionEnum.REQUEUED,
      attempt: 1,
      reason: 'sem job',
      createdAt: new Date(),
    }
    const saved = await Promise.all([health.appendRecovery({ ...recovery, id: id() }), health.appendRecovery({ ...recovery, id: id() })])
    expect(saved.filter(Boolean)).toHaveLength(1)
    expect((await health.findByTaskCode('ORB-045'))?.recoveries).toBe(1)
    expect(await health.findRecoveriesSince(new Date(0))).toMatchObject([{ taskCode: 'ORB-045' }])
  })

  it('separates unknown cost from zero and breaks it down', async () => {
    await insertAgent({ taskId: ids.first, role: 'developer', status: 'COMPLETED', cost: 0.5, tokens: 1000 })
    await insertAgent({ taskId: ids.second, role: 'reviewer', status: 'FAILED', cost: 0, tokens: 0, metadata: { costAvailable: false } })
    const query = { since: new Date(0), until: new Date(Date.now() + 1000), projectTaskId: ids.task }
    expect(await health.findCosts({ ...query, dimension: CostDimensionEnum.EXECUTION })).toMatchObject([
      { label: 'execução 1', knownCostUsd: 0.5, unknownCostExecutions: 0 },
      { label: 'execução 2', knownCostUsd: 0, unknownCostExecutions: 1 },
    ])
    for (const dimension of Object.values(CostDimensionEnum)) expect((await health.findCosts({ ...query, dimension })).length).toBeGreaterThan(0)
  })

  it('marks an agent without a sign of life as interrupted, with unknown cost', async () => {
    const stale = await insertAgent({ taskId: ids.second, role: 'developer', status: 'RUNNING', cost: 0, tokens: 0, minutesAgo: 30 })
    const alive = await insertAgent({ taskId: ids.second, role: 'developer', status: 'RUNNING', cost: 0, tokens: 0, minutesAgo: 30 })
    await dataSource.query('UPDATE agent_executions SET last_heartbeat_at = now() WHERE id = $1', [alive])
    expect(await health.interruptStaleAgents(new Date(Date.now() - 180_000))).toBe(1)
    expect((await health.findRunningAgents()).map((agent) => agent.executionId)).toEqual([alive])
    const [row] = await dataSource.query('SELECT status, metadata FROM agent_executions WHERE id = $1', [stale])
    expect(row).toMatchObject({ status: 'FAILED', metadata: { costAvailable: false, interrupted: true } })
  })

  it('builds the timeline, tool usage and flow metrics', async () => {
    const timeline = await health.findTimeline(ids.task, 20)
    expect(timeline.map((entry) => entry.summary).join('|')).toMatch(/developer começou.*resposta do dono à pergunta 1/s)
    expect(await health.findToolUsage(ids.second)).toEqual([])
    expect(await health.findFlowMetrics(new Date(0))).toMatchObject({ answeredDecisions: 1 })
  })

  it('stores an Argos review once and counts only model reviews in the budget', async () => {
    const review = {
      id: id(),
      dedupeKey: 'k1',
      subjectKind: ArgosSubjectKindEnum.REPLY,
      subjectId: 'm1',
      budgetKey: 'ORB-045',
      mode: 'SHADOW',
      provider: 'claude',
      reviewRound: 1,
      verdict: ArgosVerdictEnum.SATISFIED,
      recommendedAction: ArgosActionEnum.ACCEPT,
      goalSatisfied: true,
      requiresHumanDecision: false,
      confidence: 1,
      confirmedFacts: ['f'],
      missingEvidence: [],
      contradictions: [],
      followUpMessage: null,
      reasonSummary: 'ok',
      usage: { durationMs: 1, costUsd: 0.02 },
      createdAt: new Date(),
    }
    await argosReviews.append(review)
    await argosReviews.append({ ...review, id: id() })
    await argosReviews.append({ ...review, id: id(), dedupeKey: 'k2', provider: 'deterministic', usage: { durationMs: 0, costUsd: 0 } })
    expect(await argosReviews.findSpend(new Date(0), 'ORB-045')).toEqual({ reviews: 1, knownCostUsd: 0.02 })
    expect(await argosReviews.findByDedupeKey('k1')).toMatchObject({ confirmedFacts: ['f'], usage: { costUsd: 0.02 } })
  })

  it('reads the details of the last execution and the latest plan', async () => {
    const [{ columns }] = await dataSource.query(
      `SELECT array_agg(column_name::text) AS columns FROM information_schema.columns WHERE table_name IN ('workflow_steps', 'plan_revisions')`,
    )
    expect(columns).toEqual(expect.arrayContaining(['node_key', 'result', 'plan_text', 'revision', 'demand_id']))
    expect(await health.findTaskDetails('ORB-045')).toMatchObject({ code: 'ORB-045', title: 'Registrar decisão', steps: expect.any(Array) })
    expect(await health.findTaskDetails('ORB-999')).toBeUndefined()
  })
})
