import { DataSource } from 'typeorm'
import { AgentExecutionEventOrmEntity } from '../../../../shared/agent-kit/infrastructure/persistence/agent-execution-event.orm-entity.js'
import { AgentExecutionOrmEntity } from '../../../../shared/agent-kit/infrastructure/persistence/agent-execution.orm-entity.js'
import { ConversationMessageOrmEntity } from '../../../conversations/infrastructure/persistence/conversation-message.orm-entity.js'
import { TaskOrmEntity } from '../../../tasks/infrastructure/persistence/task.orm-entity.js'
import { PlanRevisionOrmEntity } from '../persistence/plan-revision.orm-entity.js'
import { ProjectTaskOrmEntity } from '../persistence/project-task.orm-entity.js'
import { DemandCostReport } from './demand-cost.report.js'

type ExecutionSeedType = {
  taskId?: string
  agentId: string
  role: string
  costUsd: number
  minute: number
  status?: 'COMPLETED' | 'FAILED' | 'RUNNING'
  durationMs?: number | null
  turns?: number
  maxTurns?: number
  cacheRead?: number
  errorMessage?: string
  sessionId?: string
  metadata?: Record<string, unknown>
  provider?: 'anthropic' | 'codex'
}

// Conjunto sintético documentado em docs/nous/medicao-custo.md. Só roda com Postgres descartável:
// TEST_DATABASE_URL=postgres://... npx vitest run --no-file-parallelism <este arquivo>.
describe.skipIf(!process.env.TEST_DATABASE_URL)('DemandCostReport (Postgres)', () => {
  const schema = 'cost_report_' + crypto.randomUUID().replace(/-/g, '').slice(0, 8)
  const from = new Date('2030-01-10T00:00:00Z')
  const to = new Date('2030-01-11T00:00:00Z')
  const at = (minute: number) => new Date(from.getTime() + minute * 60_000)
  const ids = {
    demandOne: crypto.randomUUID(),
    demandTwo: crypto.randomUUID(),
    jobOne: crypto.randomUUID(),
    jobTwo: crypto.randomUUID(),
    jobApi: crypto.randomUUID(),
  }
  let dataSource: DataSource
  let report: DemandCostReport

  const insertExecution = async (seed: ExecutionSeedType): Promise<string> => {
    const id = crypto.randomUUID()
    const status = seed.status ?? 'COMPLETED'
    const durationMs = seed.durationMs === undefined ? 60_000 : seed.durationMs
    await dataSource.query(
      `INSERT INTO ${schema}.agent_executions (id, task_id, agent_id, agent_role, provider, model, session_id, status, started_at, finished_at,
        duration_ms, turns, input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens, total_tokens, estimated_cost_usd,
        error_message, metadata)
       VALUES ($1,$2,$3,$4,$5,'sonnet',$6,$7,$8,$9,$10,$11,1000,200,$12,0,$13,$14,$15,$16)`,
      [
        id,
        seed.taskId ?? null,
        seed.agentId,
        seed.role,
        seed.provider ?? 'anthropic',
        seed.sessionId ?? null,
        status,
        at(seed.minute),
        status === 'RUNNING' ? null : at(seed.minute + 1),
        durationMs,
        seed.turns ?? 5,
        seed.cacheRead ?? 0,
        1200 + (seed.cacheRead ?? 0),
        seed.costUsd,
        seed.errorMessage ?? null,
        { maxTurns: seed.maxTurns ?? 30, ...seed.metadata },
      ],
    )
    return id
  }

  const insertEvents = async (executionId: string, eventType: string, count: number): Promise<void> => {
    for (let index = 0; index < count; index++)
      await dataSource.query(`INSERT INTO ${schema}.agent_execution_events (id, execution_id, event_type, message, metadata) VALUES ($1,$2,$3,'x','{}')`, [
        crypto.randomUUID(),
        executionId,
        eventType,
      ])
  }

  const insertJob = (id: string, status: string, startMinute: number, endMinute: number) =>
    dataSource.query(
      `INSERT INTO ${schema}.tasks (id, request, origin, status, started_at, finished_at, created_at, updated_at) VALUES ($1,'pedido sintético','API',$2,$3,$4,$3,$4)`,
      [id, status, at(startMinute), at(endMinute)],
    )

  const insertProjectTask = (id: string, demandId: string, code: string, jobIds: string[]) =>
    dataSource.query(
      `INSERT INTO ${schema}.project_tasks (id, project_id, demand_id, code, title, type, priority, status, created_by, execution_task_ids, created_at, updated_at)
       VALUES ($1,$2,$3,$4,'Tarefa sintética','feature','medium','done','project_manager',$5,$6,$6)`,
      [id, crypto.randomUUID(), demandId, code, JSON.stringify(jobIds), at(0)],
    )

  const insertRevision = (demandId: string, revision: number, approvedMinute: number) =>
    dataSource.query(
      `INSERT INTO ${schema}.plan_revisions (id, demand_id, project_id, requester_id, revision, author, reason, operation, plan_text, shown_at, approved_at)
       VALUES ($1,$2,$3,'owner-chat',$4,'project_manager','new_request','development','Plano sintético',$5,$5)`,
      [crypto.randomUUID(), demandId, crypto.randomUUID(), revision, at(approvedMinute)],
    )

  beforeAll(async () => {
    const bootstrap = await new DataSource({ type: 'postgres', url: process.env.TEST_DATABASE_URL }).initialize()
    await bootstrap.query(`CREATE SCHEMA ${schema}`)
    await bootstrap.destroy()
    dataSource = await new DataSource({
      type: 'postgres',
      url: process.env.TEST_DATABASE_URL,
      schema,
      // O relatório usa nomes sem esquema, como em produção: cada conexão do pool aponta para o esquema descartável.
      extra: { options: `-c search_path=${schema}` },
      synchronize: true,
      entities: [
        AgentExecutionOrmEntity,
        AgentExecutionEventOrmEntity,
        TaskOrmEntity,
        ProjectTaskOrmEntity,
        PlanRevisionOrmEntity,
        ConversationMessageOrmEntity,
      ],
    }).initialize()
    report = new DemandCostReport({ query: (sql, parameters) => dataSource.query(sql, parameters) })

    // Demanda ORB-1, revisão 1: duas rodadas de Developer e Reviewer (um retorno), a segunda lendo do cache.
    await insertRevision(ids.demandOne, 1, 1)
    await insertProjectTask(ids.demandOne, ids.demandOne, 'ORB-1', [ids.jobOne])
    // Subtarefa que cita o mesmo job: o custo não pode dobrar.
    await insertProjectTask(crypto.randomUUID(), ids.demandOne, 'ORB-2', [ids.jobOne])
    await insertJob(ids.jobOne, 'COMPLETED', 2, 40)
    await insertExecution({ taskId: ids.jobOne, agentId: 'supervisor', role: 'supervisor', costUsd: 0.1, minute: 2, maxTurns: 15, turns: 16 })
    await insertExecution({
      taskId: ids.jobOne,
      agentId: 'developer',
      role: 'developer',
      costUsd: 0.5,
      minute: 5,
      metadata: {
        toolOutput: {
          estimated: true,
          byTool: {
            Bash: { calls: 3, bytes: 40_000, lines: 900, estimatedTokens: 10_000 },
            Read: { calls: 2, bytes: 8_000, lines: 200, estimatedTokens: 2_000 },
          },
          reads: { full: 2, partial: 0, repeated: 1 },
          readGate: { mode: 'observe', overLimit: 1, denied: 0 },
          bashTrim: { mode: 'observe', overLimit: 2, trimmed: 0, linesOmitted: 500, estimatedTokensSaved: 6_000 },
          repeatRead: { mode: 'observe', replaced: 0, estimatedTokensSaved: 0 },
          compactions: 0,
          hookFailures: 0,
        },
      },
    })
    const firstReview = await insertExecution({ taskId: ids.jobOne, agentId: 'reviewer', role: 'reviewer', costUsd: 0.2, minute: 10 })
    await dataSource.query(
      `INSERT INTO ${schema}.agent_execution_events (id, execution_id, event_type, message, metadata) VALUES ($1,$2,'TOOL_REQUESTED','x',$3), ($4,$2,'TOOL_REQUESTED','x',$3)`,
      [crypto.randomUUID(), firstReview, { toolName: 'Skill', skillName: 'owasp-security' }, crypto.randomUUID()],
    )
    await insertEvents(firstReview, 'API_RETRY', 2)
    await insertEvents(firstReview, 'TOOL_REQUESTED', 4)
    await insertExecution({ taskId: ids.jobOne, agentId: 'developer', role: 'developer', costUsd: 0.3, minute: 15, cacheRead: 90_000 })
    await insertExecution({ taskId: ids.jobOne, agentId: 'reviewer', role: 'reviewer', costUsd: 0.1, minute: 20 })
    await insertExecution({ taskId: ids.jobOne, agentId: 'documentation', role: 'documentation', costUsd: 0.05, minute: 25 })
    await insertExecution({ taskId: ids.jobOne, agentId: 'finalizer', role: 'finalizer', costUsd: 0.01, minute: 30 })

    // Demanda ORB-3: o Developer falha sem métricas e depois estoura o orçamento.
    await insertRevision(ids.demandTwo, 1, 50)
    await insertRevision(ids.demandTwo, 2, 55)
    await insertProjectTask(ids.demandTwo, ids.demandTwo, 'ORB-3', [ids.jobTwo])
    await insertJob(ids.jobTwo, 'FAILED', 60, 90)
    await insertExecution({ taskId: ids.jobTwo, agentId: 'supervisor', role: 'supervisor', costUsd: 0.08, minute: 60, maxTurns: 20, turns: 35 })
    await insertExecution({ taskId: ids.jobTwo, agentId: 'developer', role: 'developer', costUsd: 0, minute: 62, status: 'FAILED', durationMs: null })
    await insertExecution({
      taskId: ids.jobTwo,
      agentId: 'developer',
      role: 'developer',
      costUsd: 5,
      minute: 70,
      status: 'FAILED',
      errorMessage: 'error_max_budget_usd',
      metadata: { resultSubtype: 'error_max_budget_usd' },
    })

    // Job da API, sem demanda: sessão retomada (custo acumulado pelo SDK) e Developer no Codex (sem USD).
    await insertJob(ids.jobApi, 'COMPLETED', 100, 130)
    await insertExecution({ taskId: ids.jobApi, agentId: 'supervisor', role: 'supervisor', costUsd: 0.4, minute: 100, sessionId: 'session-a' })
    await insertExecution({
      taskId: ids.jobApi,
      agentId: 'supervisor',
      role: 'supervisor',
      costUsd: 0.7,
      minute: 105,
      sessionId: 'session-a',
      metadata: { resumed: true },
    })
    await insertExecution({
      taskId: ids.jobApi,
      agentId: 'developer',
      role: 'developer',
      costUsd: 0,
      minute: 110,
      provider: 'codex',
      metadata: { costAvailable: false },
    })

    // Conversa: três chamadas (James e o resumidor) para duas mensagens do dono, e uma execução fora da janela.
    for (const minute of [200, 201, 202]) await insertExecution({ agentId: 'conversational', role: 'conversational', costUsd: 0.01, minute })
    await insertExecution({ agentId: 'conversational', role: 'conversational', costUsd: 9, minute: -60 })
    for (const minute of [199, 201])
      await dataSource.query(`INSERT INTO ${schema}.conversation_messages (id, conversation_id, role, text, created_at) VALUES ($1,$2,'REQUESTER','oi',$3)`, [
        crypto.randomUUID(),
        crypto.randomUUID(),
        at(minute),
      ])
  })

  afterAll(async () => {
    await dataSource?.query(`DROP SCHEMA ${schema} CASCADE`)
    await dataSource?.destroy()
  })

  it('reconciles the aggregated total with the sum of the executions and separates conversation from technical work', async () => {
    const demandCostReport = await report.build({ from, to })
    expect(demandCostReport.technical.knownCostUsd).toBeCloseTo(0.1 + 0.5 + 0.2 + 0.3 + 0.1 + 0.05 + 0.01 + 0.08 + 5 + 0.4 + 0.3, 6)
    expect(demandCostReport.reconciliation.matches).toBe(true)
    expect(demandCostReport.conversation).toMatchObject({ executions: 3, knownCostUsd: expect.closeTo(0.03, 6) })
    expect(demandCostReport.indicators.conversationalCallsPerMessage).toBe(1.5)
  })

  it('keeps unknown costs apart from zero and counts a resumed session only by its difference', async () => {
    const { jobs, technical } = await report.build({ from, to })
    const byJob = Object.fromEntries(jobs.map((jobCost) => [jobCost.jobId, jobCost]))
    expect(technical.unknownCostExecutions).toBe(2)
    expect(byJob[ids.jobTwo]).toMatchObject({ unknownCostExecutions: 1, knownCostUsd: expect.closeTo(5.08, 6), budgetStops: 1, failedExecutions: 2 })
    expect(byJob[ids.jobApi]).toMatchObject({ unknownCostExecutions: 1, knownCostUsd: expect.closeTo(0.7, 6), demandId: undefined })
  })

  it('reports rounds, Reviewer returns, retries and revision per job without duplicating through events or subtasks', async () => {
    const { jobs, demands } = await report.build({ from, to })
    const jobOne = jobs.find((jobCost) => jobCost.jobId === ids.jobOne)
    expect(jobOne).toMatchObject({
      demandCode: 'ORB-1',
      revision: 1,
      executions: 7,
      knownCostUsd: expect.closeTo(1.26, 6),
      developerRounds: 2,
      reviewerReturns: 1,
      apiRetries: 2,
      durationMs: 38 * 60_000,
    })
    expect(jobs.find((jobCost) => jobCost.jobId === ids.jobTwo)?.revision).toBe(2)
    expect(demands.map((demandCost) => demandCost.demandCode)).toEqual(['ORB-3', 'ORB-1', undefined])
  })

  it('separates completed from incomplete jobs in the indicators', async () => {
    const { indicators } = await report.build({ from, to })
    expect(indicators).toMatchObject({
      technicalJobs: 3,
      completedJobs: 2,
      incompleteJobs: 1,
      completedJobsCostUsd: expect.closeTo(1.96, 6),
      incompleteJobsCostUsd: expect.closeTo(5.08, 6),
      costPerCompletedJobUsd: expect.closeTo((1.96 + 5.08) / 2, 6),
      reviewerReturns: 1,
      budgetStops: 1,
    })
    expect(indicators.jobDurationP50Ms).toBe(30 * 60_000)
  })

  it('compares each execution with the maxTurns it ran with', async () => {
    const { turnLimits } = await report.build({ from, to })
    expect(turnLimits.filter((turnLimit) => turnLimit.agentId === 'supervisor')).toEqual([
      expect.objectContaining({ maxTurns: 15, executions: 1, overLimit: 0, maxTurnsObserved: 16 }),
      expect.objectContaining({ maxTurns: 20, executions: 1, overLimit: 1, maxTurnsObserved: 35 }),
      expect.objectContaining({ maxTurns: 30 }),
    ])
  })

  it('ranks tool output consumers and sums what the token hooks would save, apart from the real tokens', async () => {
    const { toolOutputConsumers, tokenSavings, agents } = await report.build({ from, to })

    expect(toolOutputConsumers.slice(0, 2)).toEqual([
      { agentId: 'developer', toolName: 'Bash', executions: 1, calls: 3, bytes: 40_000, estimatedTokens: 10_000 },
      { agentId: 'developer', toolName: 'Read', executions: 1, calls: 2, bytes: 8_000, estimatedTokens: 2_000 },
    ])
    expect(tokenSavings).toEqual([
      expect.objectContaining({ bashTrimMode: 'observe', measuredExecutions: 1, bashEstimatedTokensSaved: 6_000, readsOverLimit: 1, repeatedReads: 1 }),
    ])
    const reviewer = agents.find((agentCost) => agentCost.agentId === 'reviewer' && !agentCost.conversational)
    expect(reviewer).toMatchObject({ inputTokens: expect.any(Number), outputTokens: expect.any(Number) })
    expect(reviewer?.cacheHitRatio).toBeGreaterThanOrEqual(0)
  })

  it('shows which on-demand skills each agent really opened (RM-022)', async () => {
    const { skills, jobs } = await report.build({ from, to })
    expect(skills).toEqual([{ agentId: 'reviewer', skillName: 'owasp-security', executionsOpening: 1, executions: 2 }])
    expect(jobs.find((jobCost) => jobCost.jobId === ids.jobOne)?.knownCostUsd).toBeCloseTo(1.26, 6)
  })

  it('adds a new review round to the cost exactly once', async () => {
    const before = await report.build({ from, to })
    await insertExecution({ taskId: ids.jobOne, agentId: 'reviewer', role: 'reviewer', costUsd: 0.05, minute: 33 })
    const extraRound = await insertExecution({ taskId: ids.jobOne, agentId: 'developer', role: 'developer', costUsd: 0.25, minute: 35 })
    await insertEvents(extraRound, 'TOOL_REQUESTED', 3)
    await insertEvents(extraRound, 'API_RETRY', 1)
    const after = await report.build({ from, to })
    const findJobOne = (demandCostReport: typeof before) => demandCostReport.jobs.find((jobCost) => jobCost.jobId === ids.jobOne)!
    expect(findJobOne(after).knownCostUsd - findJobOne(before).knownCostUsd).toBeCloseTo(0.3, 6)
    expect(after.technical.knownCostUsd - before.technical.knownCostUsd).toBeCloseTo(0.3, 6)
    expect(findJobOne(after)).toMatchObject({ executions: 9, developerRounds: 3, reviewerRounds: 3, reviewerReturns: 2, apiRetries: 3 })
    expect(after.reconciliation.matches).toBe(true)
  })
})
