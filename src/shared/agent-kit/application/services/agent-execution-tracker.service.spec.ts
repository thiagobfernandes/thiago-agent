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
    await agentExecutionTracker.fail(agentExecutionEntity, 'boom')

    expect(agentExecutionEntity.status).toBe(AgentExecutionStatusEnum.FAILED)
    expect(agentExecutionEntity.errorMessage).toBe('boom')
  })
})
