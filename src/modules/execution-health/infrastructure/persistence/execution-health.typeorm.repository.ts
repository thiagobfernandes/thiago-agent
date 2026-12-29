import { Injectable } from '@nestjs/common'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ExecutionHealthRepositoryPort } from '../../domain/ports/execution-health.repository.port.js'
import type {
  AgentActivityType,
  ExecutionCostQueryType,
  ExecutionCostType,
  ExecutionRecoveryType,
  ExecutionSnapshotType,
  FlowMetricsType,
  TaskDetailsType,
  TimelineEntryType,
} from '../../domain/types/execution-health.type.js'
import {
  APPEND_RECOVERY_SQL,
  buildCostSql,
  FLOW_METRICS_SQL,
  INTERRUPT_STALE_AGENTS_SQL,
  OPEN_EXECUTIONS_SQL,
  RECOVERIES_SQL,
  RUNNING_AGENTS_SQL,
  TASK_BY_CODE_SQL,
  TASK_DETAILS_SQL,
  TASK_STEPS_SQL,
  TIMELINE_SQL,
  TOOL_USAGE_SQL,
} from './execution-health.sql.js'

// oxlint-disable-next-line typescript/no-explicit-any -- linha crua do driver, convertida campo a campo abaixo
type RowType = Record<string, any>

@Injectable()
export class ExecutionHealthTypeormRepository extends ExecutionHealthRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  async findOpenExecutions(): Promise<ExecutionSnapshotType[]> {
    return (await this.query(OPEN_EXECUTIONS_SQL)).map(mapSnapshot)
  }

  async findByTaskCode(code: string): Promise<ExecutionSnapshotType | undefined> {
    const [row] = await this.query(TASK_BY_CODE_SQL, [code])
    return row && mapSnapshot(row)
  }

  async findTaskDetails(code: string): Promise<TaskDetailsType | undefined> {
    const [row] = await this.query(TASK_DETAILS_SQL, [code])
    if (!row) return undefined
    const steps = row.execution_task_id ? await this.query(TASK_STEPS_SQL, [row.execution_task_id]) : []
    return {
      code: row.code,
      title: row.title,
      objective: row.objective ?? undefined,
      taskStatus: row.task_status,
      planText: row.plan_text ?? undefined,
      steps: steps.map((step) => ({ nodeKey: step.node_key, result: step.result })),
    }
  }

  async findRunningAgents(): Promise<AgentActivityType[]> {
    return (await this.query(RUNNING_AGENTS_SQL)).map((row) => ({
      executionId: row.id,
      agentRole: row.agent_role,
      status: row.status,
      model: row.model ?? undefined,
      startedAt: row.started_at,
      heartbeatAt: row.last_heartbeat_at ?? undefined,
      progressAt: row.last_progress_at ?? undefined,
      taskCode: row.code ?? undefined,
    }))
  }

  async findTimeline(projectTaskId: string, limit: number): Promise<TimelineEntryType[]> {
    return (await this.query(TIMELINE_SQL, [projectTaskId, limit])).map((row) => ({ at: row.at, summary: row.summary })).reverse()
  }

  async findToolUsage(executionTaskId: string): Promise<{ toolName: string; calls: number }[]> {
    return (await this.query(TOOL_USAGE_SQL, [executionTaskId])).map((row) => ({ toolName: row.tool_name, calls: row.calls }))
  }

  async findCosts({ since, until, dimension, projectTaskId }: ExecutionCostQueryType): Promise<ExecutionCostType[]> {
    return (await this.query(buildCostSql(dimension), [since, until, projectTaskId ?? null])).map((row) => ({
      label: row.label,
      executions: row.executions,
      tokens: row.tokens,
      cacheReadTokens: row.cache_read_tokens,
      knownCostUsd: row.known_cost_usd,
      unknownCostExecutions: row.unknown_cost_executions,
    }))
  }

  async findFlowMetrics(since: Date): Promise<FlowMetricsType> {
    const [row] = await this.query(FLOW_METRICS_SQL, [since])
    return {
      finishedTasks: row.finished_tasks,
      deliveredTasks: row.delivered_tasks,
      reworkedTasks: row.reworked_tasks,
      answeredDecisions: row.answered_decisions,
      averageHumanWaitMs: row.average_human_wait_ms ?? undefined,
    }
  }

  async findRecoveriesSince(since: Date): Promise<(ExecutionRecoveryType & { taskCode?: string })[]> {
    return (await this.query(RECOVERIES_SQL, [since])).map((row) => ({
      id: row.id,
      executionTaskId: row.execution_task_id,
      projectTaskId: row.project_task_id ?? undefined,
      action: row.action,
      attempt: row.attempt,
      reason: row.reason,
      createdAt: row.created_at,
      taskCode: row.code ?? undefined,
    }))
  }

  async appendRecovery(executionRecovery: ExecutionRecoveryType): Promise<boolean> {
    const rows = await this.query(APPEND_RECOVERY_SQL, [
      executionRecovery.id,
      executionRecovery.executionTaskId,
      executionRecovery.projectTaskId ?? null,
      executionRecovery.action,
      executionRecovery.attempt,
      executionRecovery.reason,
      executionRecovery.createdAt,
    ])
    return rows.length > 0
  }

  async interruptStaleAgents(staleBefore: Date): Promise<number> {
    const [row] = await this.query(INTERRUPT_STALE_AGENTS_SQL, [staleBefore])
    return row.total
  }

  private async query(sql: string, parameters: unknown[] = []): Promise<RowType[]> {
    return this.transactionalManager.manager.query(sql, parameters)
  }
}

function mapSnapshot(row: RowType): ExecutionSnapshotType {
  return {
    executionTaskId: row.execution_task_id ?? undefined,
    executionStatus: row.execution_status ?? undefined,
    createdAt: row.created_at ?? undefined,
    startedAt: row.started_at ?? undefined,
    updatedAt: row.updated_at ?? undefined,
    attempt: row.attempt,
    projectTaskId: row.project_task_id ?? undefined,
    code: row.code ?? undefined,
    title: row.title ?? undefined,
    taskStatus: row.task_status ?? undefined,
    blockedReason: row.blocked_reason ?? undefined,
    taskType: row.task_type ?? undefined,
    operationCategory: row.operation_category ?? undefined,
    projectId: row.project_id ?? undefined,
    projectName: row.project_name ?? undefined,
    account: row.account ?? undefined,
    cardSyncPending: row.card_sync_pending,
    cardSyncError: row.card_sync_error ?? undefined,
    lastStepKey: row.last_step_key ?? undefined,
    lastStepAt: row.last_step_at ?? undefined,
    agent: row.agent_execution_id
      ? {
          executionId: row.agent_execution_id,
          agentRole: row.agent_role,
          status: row.agent_status,
          model: row.agent_model ?? undefined,
          startedAt: row.agent_started_at,
          heartbeatAt: row.last_heartbeat_at ?? undefined,
          progressAt: row.last_progress_at ?? undefined,
        }
      : undefined,
    recoveries: row.recoveries,
    lastRecoveryAt: row.last_recovery_at ?? undefined,
    legacyAnswerTruncated: row.legacy_answer_truncated,
  }
}
