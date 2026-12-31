import { Injectable } from '@nestjs/common'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { StudioReadRepositoryPort } from '../../domain/ports/studio-read.repository.port.js'
import type {
  StudioAgentRunFilterType,
  StudioAgentRunType,
  StudioAgentType,
  StudioDecisionType,
  StudioExecutionType,
  StudioInboxType,
  StudioMessageType,
  StudioOverviewType,
  StudioPlanType,
  StudioProjectType,
  StudioTaskDetailType,
  StudioTaskFilterType,
  StudioTaskType,
} from '../../domain/types/studio.type.js'
import {
  ACTIVITIES_SQL,
  AGENTS_SQL,
  APPROVALS_SQL,
  BLOCKED_TASKS_SQL,
  DEMAND_TASKS_SQL,
  EXECUTIONS_SQL,
  LATEST_PLAN_SQL,
  MESSAGES_SQL,
  OVERVIEW_COUNTS_SQL,
  OVERVIEW_TOTALS_SQL,
  PROJECTS_SQL,
  RUNS_SQL,
  STEPS_SQL,
  TASK_BY_CODE_SQL,
  TASK_DECISIONS_SQL,
  TASK_RUNS_SQL,
  TASKS_SQL,
} from './studio.sql.js'

// oxlint-disable-next-line typescript/no-explicit-any -- linha crua do driver, convertida campo a campo abaixo
type RowType = Record<string, any>

const EPOCH = new Date(0)
const RECENT_FAILURES_LIMIT = 10
const RECENT_FAILURE_WINDOW_MS = 24 * 60 * 60 * 1000

@Injectable()
export class StudioReadTypeormRepository extends StudioReadRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  async findOverview(since: Date): Promise<StudioOverviewType> {
    const now = new Date()
    const [[totals], [counts], running, failures] = await Promise.all([
      this.query(OVERVIEW_TOTALS_SQL, [since, now]),
      this.query(OVERVIEW_COUNTS_SQL),
      this.query(RUNS_SQL, [EPOCH, now, null, 'RUNNING', 50]),
      this.query(RUNS_SQL, [new Date(now.getTime() - RECENT_FAILURE_WINDOW_MS), now, null, 'FAILED', RECENT_FAILURES_LIMIT]),
    ])
    return {
      running: running.map(mapAgentRun),
      recentFailures: failures.map(mapAgentRun),
      pendingDecisions: counts.pending_decisions,
      awaitingApproval: counts.awaiting_approval,
      blockedTasks: counts.blocked_tasks,
      activeTasks: counts.active_tasks,
      todayExecutions: totals.executions,
      todayCostUsd: totals.cost_usd,
      todayUnknownCostExecutions: totals.unknown_cost_executions,
    }
  }

  async findProjects(): Promise<StudioProjectType[]> {
    return (await this.query(PROJECTS_SQL)).map(mapProject)
  }

  async findTasks({ projectSlug, statuses, limit, offset }: StudioTaskFilterType): Promise<StudioTaskType[]> {
    return (await this.query(TASKS_SQL, [projectSlug ?? null, statuses?.length ? statuses : null, limit, offset ?? 0])).map(mapTask)
  }

  async findTaskByCode(code: string): Promise<StudioTaskDetailType | undefined> {
    const [row] = await this.query(TASK_BY_CODE_SQL, [code])
    if (!row) return undefined
    const executionTaskIds: string[] = row.execution_task_ids ?? []
    const [plan, executions, decisions, activities, demandTasks] = await Promise.all([
      this.findLatestPlan(row.demand_id),
      this.findExecutions(executionTaskIds),
      this.query(TASK_DECISIONS_SQL, [row.id, null]),
      this.query(ACTIVITIES_SQL, [row.id]),
      row.demand_id === row.id ? this.query(DEMAND_TASKS_SQL, [row.id]) : Promise.resolve([]),
    ])
    return {
      ...mapTask(row),
      objective: row.objective ?? undefined,
      description: row.description ?? undefined,
      resultSummary: row.result_summary ?? undefined,
      acceptanceCriteria: mapStrings(row.acceptance_criteria),
      plan,
      executions,
      decisions: decisions.map(mapDecision),
      activities: activities.map((activity) => ({ type: activity.type, summary: activity.summary ?? undefined, createdAt: activity.created_at })),
      demandTasks: demandTasks.filter((demandTask) => demandTask.id !== row.id).map(mapTask),
    }
  }

  async findInbox(): Promise<StudioInboxType> {
    const [decisions, approvals, blocked] = await Promise.all([
      this.query(TASK_DECISIONS_SQL, [null, 'pending']),
      this.query(APPROVALS_SQL),
      this.query(BLOCKED_TASKS_SQL),
    ])
    return {
      decisions: decisions.map(mapDecision),
      approvals: approvals.map((approval) => ({
        code: approval.code,
        title: approval.title,
        projectSlug: approval.project_slug,
        projectName: approval.project_name,
        tasks: approval.tasks,
        plan: mapPlan(approval),
        updatedAt: approval.updated_at,
      })),
      blocked: blocked.map(mapTask),
    }
  }

  async findAgentRuns({ agentId, status, limit }: StudioAgentRunFilterType): Promise<StudioAgentRunType[]> {
    return (await this.query(RUNS_SQL, [EPOCH, new Date(), agentId ?? null, status ?? null, limit])).map(mapAgentRun)
  }

  async findAgents(since: Date): Promise<StudioAgentType[]> {
    return (await this.query(AGENTS_SQL, [since, new Date()])).map((agent) => ({
      agentId: agent.agent_id,
      agentRole: agent.agent_role,
      executions: agent.executions,
      failures: agent.failures,
      running: agent.running,
      totalTokens: agent.total_tokens,
      costUsd: agent.cost_usd,
      unknownCostExecutions: agent.unknown_cost_executions,
      lastRunAt: agent.last_run_at ?? undefined,
      models: agent.models ?? [],
    }))
  }

  async findMessages(requesterId: string, after: Date | undefined, limit: number, before?: string, since?: string): Promise<StudioMessageType[]> {
    const rows = await this.query(MESSAGES_SQL, [requesterId, after ?? null, limit, before ?? null, since ?? null])
    return (since ? rows : rows.reverse()).map((message) => ({
      id: message.id,
      commandId: message.command_id ?? undefined,
      turnStatus: message.turn_status ?? undefined,
      demandCode: message.demand_code ?? undefined,
      demandStatus: message.demand_status ?? undefined,
      linkedRuns: message.linked_runs?.slice(0, 50),
      runsTruncated: message.linked_runs?.length > 50,
      role: message.role,
      text: message.text,
      taskId: message.task_id ?? undefined,
      createdAt: message.created_at,
    }))
  }

  private async findLatestPlan(demandId: string): Promise<StudioPlanType | undefined> {
    const [row] = await this.query(LATEST_PLAN_SQL, [demandId])
    return row ? mapPlan(row) : undefined
  }

  private async findExecutions(executionTaskIds: string[]): Promise<StudioExecutionType[]> {
    if (!executionTaskIds.length) return []
    const [executions, steps, runs] = await Promise.all([
      this.query(EXECUTIONS_SQL, [JSON.stringify(executionTaskIds)]),
      this.query(STEPS_SQL, [executionTaskIds]),
      this.query(TASK_RUNS_SQL, [EPOCH, new Date(), executionTaskIds]),
    ])
    return executions.map((execution) => ({
      id: execution.id,
      position: execution.position,
      status: execution.status,
      result: execution.result ?? undefined,
      failureReason: execution.failure_reason ?? undefined,
      totalCostUsd: execution.total_cost_usd ?? undefined,
      startedAt: execution.started_at ?? undefined,
      finishedAt: execution.finished_at ?? undefined,
      steps: steps.filter((step) => step.task_id === execution.id).map((step) => ({ nodeKey: step.node_key, createdAt: step.created_at })),
      agentRuns: runs.filter((run) => run.execution_task_id === execution.id).map(mapAgentRun),
    }))
  }

  private async query(sql: string, parameters: unknown[] = []): Promise<RowType[]> {
    return this.transactionalManager.manager.query(sql, parameters)
  }
}

function mapProject(row: RowType): StudioProjectType {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    status: row.status,
    openTasks: row.open_tasks,
    awaitingApproval: row.awaiting_approval,
    blocked: row.blocked,
  }
}

function mapTask(row: RowType): StudioTaskType {
  return {
    revision: row.revision,
    assignedAgent: row.assigned_agent ?? undefined,
    progress: row.progress ?? undefined,
    matchingTotal: row.matching_total,
    id: row.id,
    code: row.code,
    title: row.title,
    status: row.status,
    type: row.type,
    priority: row.priority,
    projectSlug: row.project_slug,
    projectName: row.project_name,
    demandCode: row.demand_code ?? undefined,
    operationCategory: row.operation_category ?? undefined,
    blockedReason: row.blocked_reason ?? undefined,
    executionStatus: row.execution_status ?? undefined,
    currentAgent: row.current_agent ?? undefined,
    currentAgentStatus: row.current_agent_status ?? undefined,
    totalCostUsd: row.total_cost_usd ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapAgentRun(row: RowType): StudioAgentRunType {
  return {
    id: row.id,
    executionTaskId: row.execution_task_id ?? undefined,
    taskCode: row.task_code ?? undefined,
    project: row.project ?? undefined,
    agentId: row.agent_id,
    agentRole: row.agent_role,
    provider: row.provider,
    model: row.model ?? undefined,
    status: row.status,
    startedAt: row.started_at,
    finishedAt: row.finished_at ?? undefined,
    durationMs: row.duration_ms ?? undefined,
    turns: row.turns ?? undefined,
    totalTokens: row.total_tokens ?? undefined,
    costUsd: row.cost_usd ?? undefined,
  }
}

function mapDecision(row: RowType): StudioDecisionType {
  return {
    id: row.id,
    taskCode: row.task_code,
    taskTitle: row.task_title,
    projectSlug: row.project_slug,
    questionVersion: row.question_version,
    question: row.question,
    options: mapStrings(row.options),
    status: row.status,
    response: row.response ?? undefined,
    createdAt: row.created_at,
    answeredAt: row.answered_at ?? undefined,
  }
}

function mapPlan(row: RowType): StudioPlanType | undefined {
  if (row.revision === null || row.revision === undefined) return undefined
  return {
    revision: row.revision,
    author: row.author ?? undefined,
    reason: row.reason ?? undefined,
    planText: row.plan_text,
    shownAt: row.shown_at ?? undefined,
    approvedAt: row.approved_at ?? undefined,
  }
}

function mapStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}
