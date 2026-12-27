import type { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import type { OutboxService } from '../../../../shared/outbox/index.js'
import { TaskJobStateEnum, type FindTaskJobStateUseCase } from '../../../tasks/index.js'
import type { ExecutionHealthRepositoryPort } from '../../domain/ports/execution-health.repository.port.js'
import type { ExecutionRecoveryType, ExecutionSnapshotType } from '../../domain/types/execution-health.type.js'
import { ExecutionWatchdogService } from './execution-watchdog.service.js'

const NOW = new Date('2026-12-27T06:00:00Z')
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000)

function setup(snapshot: Partial<ExecutionSnapshotType>, jobState = TaskJobStateEnum.MISSING) {
  const recoveries: ExecutionRecoveryType[] = []
  const outboxMessages: { target: string; idempotencyKey: string; payload: Record<string, unknown> }[] = []
  const state = { jobState }
  const executionSnapshot: ExecutionSnapshotType = {
    executionTaskId: 'execution-2',
    executionStatus: 'QUEUED',
    updatedAt: minutesAgo(10),
    attempt: 2,
    projectTaskId: 'task-1',
    code: 'ORB-045',
    taskStatus: 'in_development',
    cardSyncPending: false,
    recoveries: 0,
    legacyAnswerTruncated: false,
    ...snapshot,
  }
  const repository = {
    interruptStaleAgents: vi.fn(async () => 0),
    findOpenExecutions: async () => {
      const requeued = recoveries.filter((recovery) => recovery.action === 'requeued')
      return [{ ...executionSnapshot, recoveries: executionSnapshot.recoveries + requeued.length }]
    },
    appendRecovery: async (recovery: ExecutionRecoveryType) => {
      if (recoveries.some((saved) => saved.action === recovery.action && saved.attempt === recovery.attempt)) return false
      recoveries.push(recovery)
      return true
    },
  }
  const watchdog = new ExecutionWatchdogService(
    repository as unknown as ExecutionHealthRepositoryPort,
    { execute: async () => state.jobState } as unknown as FindTaskJobStateUseCase,
    { enqueue: async (message: (typeof outboxMessages)[number]) => void outboxMessages.push(message) } as unknown as OutboxService,
    { run: async (work: () => Promise<unknown>) => work() } as unknown as UnitOfWorkPort,
  )
  return { watchdog, recoveries, outboxMessages, repository, state }
}

describe('ExecutionWatchdogService', () => {
  it('puts back in the queue an execution created by an answer that never got a job', async () => {
    const { watchdog, outboxMessages } = setup({})
    expect(await watchdog.sweep(NOW)).toMatchObject({ recovered: 1, escalated: 0 })
    expect(outboxMessages).toMatchObject([
      { target: 'task-queue', operation: 'recover', idempotencyKey: 'task-queue:execution-2:recover:1', payload: { taskId: 'execution-2' } },
    ])
  })

  it('recovers a started execution whose process died and whose job is gone', async () => {
    const { watchdog, outboxMessages } = setup({ executionStatus: 'RUNNING', startedAt: minutesAgo(30), lastStepAt: minutesAgo(20) })
    await watchdog.sweep(NOW)
    expect(outboxMessages).toMatchObject([{ operation: 'recover' }])
  })

  it('stops after the limit and tells the owner once', async () => {
    const { watchdog, outboxMessages } = setup({ recoveries: 3 })
    await watchdog.sweep(NOW)
    await watchdog.sweep(NOW)
    expect(outboxMessages).toHaveLength(1)
    expect(outboxMessages[0]).toMatchObject({ target: 'owner', payload: { text: expect.stringContaining('3 vez(es)') } })
  })

  it('does not run a decision that was stored truncated', async () => {
    const { watchdog, outboxMessages } = setup({ legacyAnswerTruncated: true })
    expect(await watchdog.sweep(NOW)).toMatchObject({ recovered: 0, escalated: 1 })
    expect(outboxMessages).toMatchObject([{ target: 'owner', payload: { text: expect.stringContaining('responde ORB-045') } }])
  })

  it.each([
    ['waiting for the owner', { taskStatus: 'blocked' }, TaskJobStateEnum.MISSING],
    ['waiting for the card', { cardSyncPending: true }, TaskJobStateEnum.MISSING],
    ['waiting in the queue', {}, TaskJobStateEnum.WAITING],
    ['just created', { updatedAt: minutesAgo(1) }, TaskJobStateEnum.MISSING],
    ['paused for a retry', { executionStatus: 'RUNNING', startedAt: minutesAgo(300) }, TaskJobStateEnum.WAITING],
    [
      'an agent still alive without a job',
      {
        executionStatus: 'RUNNING',
        agent: { executionId: 'a', agentRole: 'developer', status: 'RUNNING', startedAt: minutesAgo(9), heartbeatAt: minutesAgo(1) },
      },
      TaskJobStateEnum.MISSING,
    ],
    [
      'an agent with recent progress',
      {
        executionStatus: 'RUNNING',
        agent: { executionId: 'a', agentRole: 'developer', status: 'RUNNING', startedAt: minutesAgo(90), progressAt: minutesAgo(5) },
      },
      TaskJobStateEnum.ACTIVE,
    ],
  ])('leaves alone an execution %s', async (_name, snapshot, jobState) => {
    const { watchdog, outboxMessages } = setup(snapshot, jobState)
    expect(await watchdog.sweep(NOW)).toMatchObject({ recovered: 0, escalated: 0 })
    expect(outboxMessages).toEqual([])
  })

  it('reports heartbeat without progress once and never interrupts it', async () => {
    const agent = {
      executionId: 'a',
      agentRole: 'developer',
      status: 'RUNNING',
      startedAt: minutesAgo(90),
      heartbeatAt: minutesAgo(0),
      progressAt: minutesAgo(45),
    }
    const { watchdog, outboxMessages } = setup({ executionStatus: 'RUNNING', agent }, TaskJobStateEnum.ACTIVE)
    await watchdog.sweep(NOW)
    await watchdog.sweep(NOW)
    expect(outboxMessages).toHaveLength(1)
    expect(outboxMessages[0]).toMatchObject({ target: 'owner', payload: { text: expect.stringContaining('Não interrompi') } })
  })

  it('does not wake up an execution abandoned long ago', async () => {
    const { watchdog, outboxMessages } = setup({ updatedAt: minutesAgo(60 * 48) })
    await watchdog.sweep(NOW)
    expect(outboxMessages).toMatchObject([{ target: 'owner' }])
  })

  it('keeps checking the other executions when the queue fails for one', async () => {
    const { watchdog, repository } = setup({})
    const [snapshot] = await repository.findOpenExecutions()
    repository.findOpenExecutions = async () => [{ ...snapshot, executionTaskId: 'broken' }, snapshot]
    const jobStates = { execute: async (id: string) => (id === 'broken' ? Promise.reject(new Error('redis down')) : TaskJobStateEnum.MISSING) }
    Object.assign(watchdog, { findTaskJobState: jobStates })
    expect(await watchdog.sweep(NOW)).toMatchObject({ checked: 2, recovered: 1 })
  })
})
