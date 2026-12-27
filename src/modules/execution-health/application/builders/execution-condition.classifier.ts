import { TaskJobStateEnum } from '../../../tasks/index.js'
import { ExecutionConditionEnum as Condition } from '../../domain/enums/execution-condition.enum.js'
import type { ExecutionHealthLimitsType, ExecutionHealthType, ExecutionSnapshotType } from '../../domain/types/execution-health.type.js'

const CONDITION_BY_TASK_STATUS: Record<string, Condition> = {
  backlog: Condition.NOT_STARTED,
  planning: Condition.NOT_STARTED,
  awaiting_approval: Condition.WAITING_APPROVAL,
  blocked: Condition.WAITING_HUMAN,
  done: Condition.FINISHED,
  canceled: Condition.FINISHED,
}

// O cartão nunca prova atividade: quem decide é a execução, o job na fila e os sinais do agente.
export function classifyExecution(
  executionSnapshot: ExecutionSnapshotType,
  jobState: TaskJobStateEnum | undefined,
  limits: ExecutionHealthLimitsType,
  now: Date,
): ExecutionHealthType {
  const byTaskStatus = CONDITION_BY_TASK_STATUS[executionSnapshot.taskStatus ?? '']
  if (byTaskStatus) return { condition: byTaskStatus }
  if (!executionSnapshot.executionTaskId) return { condition: executionSnapshot.cardSyncPending ? Condition.WAITING_CARD : Condition.NOT_STARTED }
  if (executionSnapshot.executionStatus === 'QUEUED') return classifyQueued(executionSnapshot, jobState, limits, now)
  if (executionSnapshot.executionStatus === 'RUNNING') return classifyRunning(executionSnapshot, jobState, limits, now)
  if (!executionSnapshot.projectTaskId) return { condition: Condition.FINISHED }
  return {
    condition: isOlderThan(executionSnapshot.updatedAt, limits.queueGraceMs, now) ? Condition.INCONSISTENT : Condition.WORKING,
    since: executionSnapshot.updatedAt,
  }
}

function classifyQueued(
  executionSnapshot: ExecutionSnapshotType,
  jobState: TaskJobStateEnum | undefined,
  limits: ExecutionHealthLimitsType,
  now: Date,
): ExecutionHealthType {
  const since = findLatest(executionSnapshot.updatedAt, executionSnapshot.lastRecoveryAt)
  if (jobState === TaskJobStateEnum.ACTIVE) return { condition: Condition.STARTING, since }
  if (executionSnapshot.legacyAnswerTruncated) return { condition: Condition.ANSWER_INCOMPLETE, since }
  if (executionSnapshot.cardSyncPending) return { condition: Condition.WAITING_CARD, since }
  if (jobState === undefined || jobState === TaskJobStateEnum.WAITING || !isOlderThan(since, limits.queueGraceMs, now))
    return { condition: Condition.WAITING_QUEUE, since }
  return { condition: Condition.ORPHAN, since }
}

function classifyRunning(
  executionSnapshot: ExecutionSnapshotType,
  jobState: TaskJobStateEnum | undefined,
  limits: ExecutionHealthLimitsType,
  now: Date,
): ExecutionHealthType {
  const since = findLastSignal(executionSnapshot)
  if (jobState === TaskJobStateEnum.WAITING) return { condition: Condition.PAUSED, since }
  const { agent } = executionSnapshot
  const heartbeatAlive = agent?.status === 'RUNNING' && !isOlderThan(agent.heartbeatAt, limits.heartbeatStaleMs, now)
  const jobMissing = jobState === TaskJobStateEnum.MISSING || jobState === TaskJobStateEnum.FINISHED
  if (jobMissing && !heartbeatAlive && isOlderThan(findLatest(since, executionSnapshot.lastRecoveryAt), limits.queueGraceMs, now))
    return { condition: Condition.ORPHAN, since }
  const noProgressMs = limits.noProgressByRole[agent?.agentRole ?? ''] ?? limits.noProgressMs
  return { condition: isOlderThan(since, noProgressMs, now) ? Condition.NO_PROGRESS : Condition.WORKING, since }
}

export function findLastSignal({ agent, lastStepAt, startedAt, updatedAt }: ExecutionSnapshotType): Date | undefined {
  return findLatest(agent?.progressAt, agent?.startedAt, lastStepAt, startedAt) ?? updatedAt
}

function findLatest(...dates: (Date | undefined)[]): Date | undefined {
  const times = dates.flatMap((date) => (date ? [date.getTime()] : []))
  return times.length ? new Date(Math.max(...times)) : undefined
}

function isOlderThan(date: Date | undefined, limitMs: number, now: Date): boolean {
  return !date || now.getTime() - date.getTime() > limitMs
}
