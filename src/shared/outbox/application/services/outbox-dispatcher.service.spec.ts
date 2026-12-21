import { Logger } from '@nestjs/common'
import { OutboxHandlerOutcomeEnum } from '../../domain/outbox-handler-outcome.enum.js'
import { OutboxMessageEntity } from '../../domain/outbox-message.entity.js'
import { OutboxStatusEnum } from '../../domain/outbox-status.enum.js'
import type { OutboxRepositoryPort } from '../ports/outbox.repository.port.js'
import { OutboxDispatcherService } from './outbox-dispatcher.service.js'
import { OutboxHandlerRegistry } from './outbox-handler.registry.js'

function buildDispatcher(outboxMessages: OutboxMessageEntity[]) {
  vi.stubEnv('OUTBOX_MAX_ATTEMPTS', '2')
  const saved: OutboxMessageEntity[] = []
  const outboxRepository = {
    enqueue: vi.fn(),
    findDue: vi.fn(async () => outboxMessages),
    save: vi.fn(async (outboxMessageEntity: OutboxMessageEntity) => void saved.push(outboxMessageEntity)),
  }
  const outboxHandlerRegistry = new OutboxHandlerRegistry()
  const outboxDispatcher = new OutboxDispatcherService(outboxRepository as unknown as OutboxRepositoryPort, outboxHandlerRegistry)
  return { outboxDispatcher, outboxHandlerRegistry, saved }
}

const buildMessage = () => OutboxMessageEntity.create({ target: 'trello', operation: 'card.upsert', idempotencyKey: 'k1', payload: { projectTaskId: 't1' } })

describe('OutboxDispatcherService', () => {
  beforeEach(() => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined))
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('should mark the message as done when the handler succeeds', async () => {
    const { outboxDispatcher, outboxHandlerRegistry, saved } = buildDispatcher([buildMessage()])
    outboxHandlerRegistry.register('trello', async () => OutboxHandlerOutcomeEnum.DONE)

    await outboxDispatcher.dispatchDue()

    expect(saved[0].status).toBe(OutboxStatusEnum.DONE)
  })

  it('should mark the message as skipped when the integration is disabled', async () => {
    const { outboxDispatcher, outboxHandlerRegistry, saved } = buildDispatcher([buildMessage()])
    outboxHandlerRegistry.register('trello', async () => OutboxHandlerOutcomeEnum.SKIPPED)

    await outboxDispatcher.dispatchDue()

    expect(saved[0].status).toBe(OutboxStatusEnum.SKIPPED)
  })

  it('should schedule a retry with backoff and give up after the attempt limit', async () => {
    const outboxMessageEntity = buildMessage()
    const { outboxDispatcher, outboxHandlerRegistry } = buildDispatcher([outboxMessageEntity])
    outboxHandlerRegistry.register('trello', async () => {
      throw new Error('503 token=abc')
    })

    await outboxDispatcher.dispatchDue()
    expect(outboxMessageEntity.status).toBe(OutboxStatusEnum.PENDING)
    expect(outboxMessageEntity.nextAttemptAt.getTime()).toBeGreaterThan(Date.now())
    expect(outboxMessageEntity.lastError).not.toContain('abc')

    await outboxDispatcher.dispatchDue()
    expect(outboxMessageEntity.status).toBe(OutboxStatusEnum.FAILED)
  })

  it('should keep the message pending when no handler is registered', async () => {
    const outboxMessageEntity = buildMessage()
    const { outboxDispatcher } = buildDispatcher([outboxMessageEntity])

    await outboxDispatcher.dispatchDue()

    expect(outboxMessageEntity.status).toBe(OutboxStatusEnum.PENDING)
    expect(outboxMessageEntity.attempts).toBe(1)
  })
})

it('keeps mandatory card deliveries recoverable after the normal retry limit', async () => {
  const item = OutboxMessageEntity.create({ target: 'trello', operation: 'card.sync', idempotencyKey: 'card', payload: { projectTaskId: 'id' } })
  const { outboxDispatcher, outboxHandlerRegistry } = buildDispatcher([item])
  try {
    const sync = vi.fn().mockRejectedValueOnce(Error('offline')).mockRejectedValueOnce(Error('offline')).mockResolvedValue(OutboxHandlerOutcomeEnum.DONE)
    outboxHandlerRegistry.register('trello', sync)
    await outboxDispatcher.dispatchDue()
    await outboxDispatcher.dispatchDue()
    expect(item.status).toBe(OutboxStatusEnum.PENDING)
    await outboxDispatcher.dispatchDue()
    expect(item.status).toBe(OutboxStatusEnum.DONE)
  } finally {
    vi.unstubAllEnvs()
  }
})
