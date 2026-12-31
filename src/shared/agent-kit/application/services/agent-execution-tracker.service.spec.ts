import { AgentExecutionEventTypeEnum } from '../../domain/agent-execution-event-type.enum.js'
import { AgentExecutionEventEntity } from '../../domain/agent-execution-event.entity.js'
import { AgentExecutionStatusEnum } from '../../domain/agent-execution-status.enum.js'
import { AgentExecutionEntity } from '../../domain/agent-execution.entity.js'
import { AgentProviderEnum } from '../../domain/agent-provider.enum.js'
import { AgentRoleEnum } from '../../domain/agent-role.enum.js'
import { AgentExecutionRepositoryPort } from '../ports/agent-execution.repository.port.js'
import { AgentExecutionTrackerService } from './agent-execution-tracker.service.js'

const startProps = {
  taskId: 'task-1',
  agentId: 'developer',
  agentRole: AgentRoleEnum.DEVELOPER,
  provider: AgentProviderEnum.ANTHROPIC,
  model: 'claude-opus-5-5',
  metadata: {},
}
const metrics = {
  durationMs: 10,
  durationApiMs: 8,
  turns: 2,
  tokenUsage: { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 3, cacheCreationInputTokens: 2 },
  estimatedCostUsd: 0.5,
  metadata: {},
}

function buildRepository(save: (agentExecutionEntity: AgentExecutionEntity) => Promise<AgentExecutionEntity>) {
  return {
    save: vi.fn(save),
    recordSignal: vi.fn(async () => undefined),
    appendEvent: vi.fn(async (_agentExecutionEventEntity: AgentExecutionEventEntity) => undefined),
    findMany: vi.fn(),
    findOneById: vi.fn(),
  } satisfies AgentExecutionRepositoryPort
}

describe('AgentExecutionTrackerService', () => {
  beforeEach(() => {
    vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    vi.spyOn(process.stderr, 'write').mockReturnValue(true)
  })

  afterEach(() => vi.restoreAllMocks())

  it('should persist the execution and its lifecycle events when the execution completes', async () => {
    const agentExecutionRepository = buildRepository(async (agentExecutionEntity) => agentExecutionEntity)
    const agentExecutionTracker = new AgentExecutionTrackerService(agentExecutionRepository)

    const agentExecutionEntity = await agentExecutionTracker.start(startProps)
    await agentExecutionTracker.recordSession(agentExecutionEntity, 'session-1', 'claude-opus-5-5')
    await agentExecutionTracker.complete(agentExecutionEntity, metrics)

    const eventTypes = agentExecutionRepository.appendEvent.mock.calls.map(([agentExecutionEventEntity]) => agentExecutionEventEntity.eventType)
    expect(eventTypes).toEqual([AgentExecutionEventTypeEnum.STARTED, AgentExecutionEventTypeEnum.SESSION_INITIALIZED, AgentExecutionEventTypeEnum.COMPLETED])
    expect(agentExecutionEntity.status).toBe(AgentExecutionStatusEnum.COMPLETED)
    expect(agentExecutionEntity.sessionId).toBe('session-1')
    expect(agentExecutionEntity.totalTokens).toBe(20)
  })

  it('should not interrupt the agent when persistence fails', async () => {
    const agentExecutionRepository = buildRepository(async () => {
      throw new Error('database down')
    })
    const agentExecutionTracker = new AgentExecutionTrackerService(agentExecutionRepository)

    const agentExecutionEntity = await agentExecutionTracker.start(startProps)
    await agentExecutionTracker.fail(agentExecutionEntity, 'boom token=abc123')

    expect(agentExecutionEntity.status).toBe(AgentExecutionStatusEnum.FAILED)
    expect(agentExecutionEntity.errorMessage).toBe('boom [redacted]')
  })

  describe('signals', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it('sends heartbeats while the agent runs, apart from progress, and stops when it ends', async () => {
      const repository = buildRepository(async (entity) => entity)
      const tracker = new AgentExecutionTrackerService(repository as unknown as AgentExecutionRepositoryPort)
      const agentExecutionEntity = await tracker.start(startProps)
      const run = tracker.runWithHeartbeat(agentExecutionEntity, () => new Promise((resolve) => setTimeout(resolve, 65_000)))
      await vi.advanceTimersByTimeAsync(65_000)
      await run
      const signals = repository.recordSignal.mock.calls as unknown as [string, { progressAt?: Date }][]
      expect(signals.map(([, signal]) => Boolean(signal.progressAt))).toEqual([true, false, false])
      await vi.advanceTimersByTimeAsync(120_000)
      expect(repository.recordSignal).toHaveBeenCalledTimes(3)
    })

    it('does not write progress for every message', async () => {
      const repository = buildRepository(async (entity) => entity)
      const tracker = new AgentExecutionTrackerService(repository as unknown as AgentExecutionRepositoryPort)
      const agentExecutionEntity = await tracker.start(startProps)
      await tracker.recordProgress(agentExecutionEntity)
      await tracker.recordProgress(agentExecutionEntity)
      expect(repository.recordSignal).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(15_001)
      await tracker.recordProgress(agentExecutionEntity)
      expect(repository.recordSignal).toHaveBeenCalledTimes(2)
    })

    it('does not stop the agent when the signal can not be saved', async () => {
      const repository = { ...buildRepository(async (entity) => entity), recordSignal: vi.fn(async () => Promise.reject(new Error('db down'))) }
      const tracker = new AgentExecutionTrackerService(repository as unknown as AgentExecutionRepositoryPort)
      const agentExecutionEntity = await tracker.start(startProps)
      expect(await tracker.runWithHeartbeat(agentExecutionEntity, async () => 'ok')).toBe('ok')
    })
  })
})
