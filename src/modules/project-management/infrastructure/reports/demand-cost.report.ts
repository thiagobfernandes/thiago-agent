import type {
  AgentModelCostType,
  DemandCostIndicatorsType,
  DemandCostReportType,
  DemandCostType,
  JobCostType,
  ReportWindowType,
  SkillUsageType,
  TokenSavingsType,
  ToolOutputConsumerType,
  TrafficTotalsType,
  TurnLimitType,
} from './demand-cost-report.type.js'
import {
  AGENTS_SQL,
  JOB_DURATION_SQL,
  JOBS_SQL,
  OWNER_MESSAGES_SQL,
  SKILLS_SQL,
  TOKEN_SAVINGS_SQL,
  TOOL_OUTPUT_SQL,
  TOTALS_SQL,
  TURN_LIMIT_SQL,
} from './demand-cost-report.sql.js'

export type ReportQueryableType = { query(sql: string, parameters: unknown[]): Promise<Record<string, unknown>[]> }

const COMPLETED_JOB_STATUS = 'COMPLETED'
// Centésimo de centavo: a reconciliação compara somas de numeric(12,6) convertidas em float.
const RECONCILIATION_TOLERANCE_USD = 0.0001

export class DemandCostReport {
  constructor(private readonly database: ReportQueryableType) {}

  async build(reportWindow: ReportWindowType): Promise<DemandCostReportType> {
    const parameters = [reportWindow.from, reportWindow.to]
    // Em sequência: o relatório roda numa única conexão (transação somente leitura).
    const totalRows = await this.database.query(TOTALS_SQL, parameters)
    const jobRows = await this.database.query(JOBS_SQL, parameters)
    const agentRows = await this.database.query(AGENTS_SQL, parameters)
    const turnRows = await this.database.query(TURN_LIMIT_SQL, parameters)
    const [durationRow] = await this.database.query(JOB_DURATION_SQL, parameters)
    const [messageRow] = await this.database.query(OWNER_MESSAGES_SQL, parameters)
    const skillRows = await this.database.query(SKILLS_SQL, parameters)
    const toolOutputRows = await this.database.query(TOOL_OUTPUT_SQL, parameters)
    const tokenSavingsRows = await this.database.query(TOKEN_SAVINGS_SQL, parameters)
    const conversation = mapTotals(totalRows.find((row) => row.conversational === true))
    const technical = mapTotals(totalRows.find((row) => row.conversational === false))
    const jobs = jobRows.map(mapJob)
    return {
      window: { from: reportWindow.from.toISOString(), to: reportWindow.to.toISOString() },
      conversation,
      technical,
      reconciliation: buildReconciliation(technical, jobs),
      indicators: buildIndicators({ conversation, jobs, durationRow, ownerMessages: toNumber(messageRow?.messages) ?? 0 }),
      demands: groupByDemand(jobs),
      jobs,
      agents: agentRows.map(mapAgent),
      turnLimits: turnRows.map(mapTurnLimit),
      skills: skillRows.map(mapSkillUsage),
      toolOutputConsumers: toolOutputRows.map(mapToolOutputConsumer),
      tokenSavings: tokenSavingsRows.map(mapTokenSavings),
    }
  }
}

function buildReconciliation(technical: TrafficTotalsType, jobs: JobCostType[]): DemandCostReportType['reconciliation'] {
  const jobsKnownCostUsd = sumBy(jobs, (jobCost) => jobCost.knownCostUsd)
  return {
    executionsKnownCostUsd: technical.knownCostUsd,
    jobsKnownCostUsd,
    matches: Math.abs(jobsKnownCostUsd - technical.knownCostUsd) < RECONCILIATION_TOLERANCE_USD,
  }
}

type IndicatorSourcesType = {
  conversation: TrafficTotalsType
  jobs: JobCostType[]
  durationRow?: Record<string, unknown>
  ownerMessages: number
}

function buildIndicators({ conversation, jobs, durationRow, ownerMessages }: IndicatorSourcesType): DemandCostIndicatorsType {
  const completedJobs = jobs.filter(isCompletedJob)
  const totalCostUsd = sumBy(jobs, (jobCost) => jobCost.knownCostUsd)
  return {
    technicalJobs: jobs.length,
    completedJobs: completedJobs.length,
    incompleteJobs: jobs.length - completedJobs.length,
    costPerJobUsd: divide(totalCostUsd, jobs.length),
    // Custo de tudo (inclusive falhas e retrabalho) dividido pelo que foi entregue: o custo real de cada entrega.
    costPerCompletedJobUsd: divide(totalCostUsd, completedJobs.length),
    completedJobsCostUsd: sumBy(completedJobs, (jobCost) => jobCost.knownCostUsd),
    incompleteJobsCostUsd: sumBy(
      jobs.filter((jobCost) => !isCompletedJob(jobCost)),
      (jobCost) => jobCost.knownCostUsd,
    ),
    jobDurationP50Ms: toNumber(durationRow?.p50_ms),
    jobDurationP90Ms: toNumber(durationRow?.p90_ms),
    failedExecutions: sumBy(jobs, (jobCost) => jobCost.failedExecutions),
    reviewerReturns: sumBy(jobs, (jobCost) => jobCost.reviewerReturns),
    budgetStops: sumBy(jobs, (jobCost) => jobCost.budgetStops),
    ownerMessages,
    conversationalCallsPerMessage: divide(conversation.executions, ownerMessages),
  }
}

function groupByDemand(jobs: JobCostType[]): DemandCostType[] {
  const demands = new Map<string, DemandCostType>()
  for (const jobCost of jobs) {
    const key = jobCost.demandId ?? ''
    const demandCost = demands.get(key) ?? buildEmptyDemand(jobCost)
    demandCost.jobs += 1
    demandCost.completedJobs += isCompletedJob(jobCost) ? 1 : 0
    demandCost.knownCostUsd += jobCost.knownCostUsd
    demandCost.unknownCostExecutions += jobCost.unknownCostExecutions
    demandCost.reviewerReturns += jobCost.reviewerReturns
    if (jobCost.revision !== undefined && !demandCost.revisions.includes(jobCost.revision)) demandCost.revisions.push(jobCost.revision)
    demands.set(key, demandCost)
  }
  return [...demands.values()].toSorted((left, right) => right.knownCostUsd - left.knownCostUsd)
}

function buildEmptyDemand(jobCost: JobCostType): DemandCostType {
  return {
    demandId: jobCost.demandId,
    demandCode: jobCost.demandCode,
    jobs: 0,
    completedJobs: 0,
    revisions: [],
    knownCostUsd: 0,
    unknownCostExecutions: 0,
    reviewerReturns: 0,
  }
}

function isCompletedJob(jobCost: JobCostType): boolean {
  return jobCost.jobStatus === COMPLETED_JOB_STATUS
}

function mapTotals(row?: Record<string, unknown>): TrafficTotalsType {
  return {
    executions: toNumber(row?.executions) ?? 0,
    knownCostUsd: toNumber(row?.known_cost_usd) ?? 0,
    unknownCostExecutions: toNumber(row?.unknown_cost_executions) ?? 0,
    inputTokens: toNumber(row?.input_tokens) ?? 0,
    outputTokens: toNumber(row?.output_tokens) ?? 0,
    cacheReadInputTokens: toNumber(row?.cache_read_input_tokens) ?? 0,
    cacheCreationInputTokens: toNumber(row?.cache_creation_input_tokens) ?? 0,
    failed: toNumber(row?.failed) ?? 0,
    apiRetries: toNumber(row?.api_retries) ?? 0,
  }
}

function mapJob(row: Record<string, unknown>): JobCostType {
  return {
    jobId: toText(row.job_id) ?? '',
    demandId: toText(row.demand_id),
    demandCode: toText(row.demand_code),
    revision: toNumber(row.revision),
    jobStatus: toText(row.job_status),
    reviewApproved: typeof row.review_approved === 'boolean' ? row.review_approved : undefined,
    executions: toNumber(row.executions) ?? 0,
    knownCostUsd: toNumber(row.known_cost_usd) ?? 0,
    unknownCostExecutions: toNumber(row.unknown_cost_executions) ?? 0,
    totalTokens: toNumber(row.total_tokens) ?? 0,
    developerRounds: toNumber(row.developer_rounds) ?? 0,
    reviewerReturns: toNumber(row.reviewer_returns) ?? 0,
    reviewerRounds: toNumber(row.reviewer_rounds) ?? 0,
    failedExecutions: toNumber(row.failed_executions) ?? 0,
    budgetStops: toNumber(row.budget_stops) ?? 0,
    apiRetries: toNumber(row.api_retries) ?? 0,
    durationMs: toNumber(row.duration_ms),
  }
}

function mapAgent(row: Record<string, unknown>): AgentModelCostType {
  return {
    agentId: toText(row.agent_id) ?? '',
    model: toText(row.model) ?? '?',
    conversational: row.conversational === true,
    executions: toNumber(row.executions) ?? 0,
    knownCostUsd: toNumber(row.known_cost_usd) ?? 0,
    unknownCostExecutions: toNumber(row.unknown_cost_executions) ?? 0,
    failed: toNumber(row.failed) ?? 0,
    durationP50Ms: toNumber(row.duration_p50_ms),
    durationP90Ms: toNumber(row.duration_p90_ms),
    turnsP90: toNumber(row.turns_p90),
    maxRound: toNumber(row.max_round) ?? 0,
    ...mapTokenColumns(row),
  }
}

function mapTokenColumns(
  row: Record<string, unknown>,
): Pick<AgentModelCostType, 'inputTokens' | 'outputTokens' | 'cacheReadInputTokens' | 'cacheCreationInputTokens' | 'cacheHitRatio'> {
  const inputTokens = toNumber(row.input_tokens) ?? 0
  const cacheReadInputTokens = toNumber(row.cache_read_input_tokens) ?? 0
  const cacheCreationInputTokens = toNumber(row.cache_creation_input_tokens) ?? 0
  return {
    inputTokens,
    outputTokens: toNumber(row.output_tokens) ?? 0,
    cacheReadInputTokens,
    cacheCreationInputTokens,
    cacheHitRatio: divide(cacheReadInputTokens, inputTokens + cacheReadInputTokens + cacheCreationInputTokens),
  }
}

function mapToolOutputConsumer(row: Record<string, unknown>): ToolOutputConsumerType {
  return {
    agentId: toText(row.agent_id) ?? '',
    toolName: toText(row.tool_name) ?? '',
    executions: toNumber(row.executions) ?? 0,
    calls: toNumber(row.calls) ?? 0,
    bytes: toNumber(row.bytes) ?? 0,
    estimatedTokens: toNumber(row.estimated_tokens) ?? 0,
  }
}

function mapTokenSavings(row: Record<string, unknown>): TokenSavingsType {
  return {
    bashTrimMode: toText(row.bash_trim_mode),
    readGateMode: toText(row.read_gate_mode),
    repeatReadMode: toText(row.repeat_read_mode),
    measuredExecutions: toNumber(row.measured_executions) ?? 0,
    bashOverLimit: toNumber(row.bash_over_limit) ?? 0,
    bashEstimatedTokensSaved: toNumber(row.bash_estimated_tokens_saved) ?? 0,
    readsOverLimit: toNumber(row.reads_over_limit) ?? 0,
    readsDenied: toNumber(row.reads_denied) ?? 0,
    repeatedReads: toNumber(row.repeated_reads) ?? 0,
    repeatEstimatedTokensSaved: toNumber(row.repeat_estimated_tokens_saved) ?? 0,
    hookFailures: toNumber(row.hook_failures) ?? 0,
  }
}

function mapTurnLimit(row: Record<string, unknown>): TurnLimitType {
  return {
    agentId: toText(row.agent_id) ?? '',
    maxTurns: toNumber(row.max_turns),
    executions: toNumber(row.executions) ?? 0,
    limitReached: toNumber(row.limit_reached) ?? 0,
    overLimit: toNumber(row.over_limit) ?? 0,
    maxTurnsObserved: toNumber(row.max_turns_observed) ?? 0,
    turnsP90: toNumber(row.turns_p90),
  }
}

function mapSkillUsage(row: Record<string, unknown>): SkillUsageType {
  return {
    agentId: toText(row.agent_id) ?? '',
    skillName: toText(row.skill_name) ?? '',
    executionsOpening: toNumber(row.executions_opening) ?? 0,
    executions: toNumber(row.executions) ?? 0,
  }
}

// O pg devolve bigint e numeric como string.
function toNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function toText(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function sumBy<Item>(items: Item[], pick: (item: Item) => number): number {
  return items.reduce((total, item) => total + pick(item), 0)
}

function divide(total: number, count: number): number | undefined {
  return count > 0 ? total / count : undefined
}
