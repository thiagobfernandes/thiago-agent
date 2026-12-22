import { Logger } from '@nestjs/common'
import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'
import { InboundEventStatusEnum } from '../../domain/enums/inbound-event-status.enum.js'
import { InboundEventInMemoryRepository } from '../../infrastructure/persistence/inbound-event.in-memory.repository.js'
import { InboundEventService } from './inbound-event.service.js'

const inboundEventKey = { channel: ConversationChannelEnum.WHATSAPP, requesterId: 'chat-1', eventId: 'event-1' }

describe('InboundEventService', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('should process a new event and skip it while this same process is still on it', async () => {
    const inboundEventService = new InboundEventService(new InboundEventInMemoryRepository())

    expect(await inboundEventService.begin(inboundEventKey)).toEqual({ kind: 'process' })
    expect(await inboundEventService.begin(inboundEventKey)).toEqual({ kind: 'skip' })
  })

  it('should let a restarted process take over an event the previous process never finished', async () => {
    const inboundEventRepository = new InboundEventInMemoryRepository()
    const crashedProcess = new InboundEventService(inboundEventRepository)
    await crashedProcess.begin(inboundEventKey)
    await crashedProcess.recordRequest(inboundEventKey, 'request-message-1')

    const restartedProcess = new InboundEventService(inboundEventRepository)

    expect(await restartedProcess.begin(inboundEventKey)).toEqual({ kind: 'process', requestMessageId: 'request-message-1' })
  })

  it('should let only one of two concurrent deliveries take over a failed event', async () => {
    const inboundEventRepository = new InboundEventInMemoryRepository()
    const inboundEventService = new InboundEventService(inboundEventRepository)
    await inboundEventService.begin(inboundEventKey)
    await inboundEventService.release(inboundEventKey)

    const decisions = await Promise.all([inboundEventService.begin(inboundEventKey), inboundEventService.begin(inboundEventKey)])

    expect(decisions.map((decision) => decision.kind).sort()).toEqual(['process', 'skip'])
  })

  it('should take over its own claim once the lease expires', async () => {
    vi.useFakeTimers()
    const inboundEventService = new InboundEventService(new InboundEventInMemoryRepository())
    await inboundEventService.begin(inboundEventKey)

    vi.advanceTimersByTime(16 * 60_000)

    expect(await inboundEventService.begin(inboundEventKey)).toEqual({ kind: 'process' })
  })

  it('should replay the recorded reply until the delivery is confirmed, then skip', async () => {
    const inboundEventRepository = new InboundEventInMemoryRepository()
    const inboundEventService = new InboundEventService(inboundEventRepository)
    await inboundEventService.begin(inboundEventKey)
    await inboundEventService.recordReply(inboundEventKey, 'reply-message-1')

    expect(await new InboundEventService(inboundEventRepository).begin(inboundEventKey)).toEqual({ kind: 'replay', replyMessageId: 'reply-message-1' })

    await inboundEventService.markSent(inboundEventKey)
    expect(await new InboundEventService(inboundEventRepository).begin(inboundEventKey)).toEqual({ kind: 'skip' })
  })

  it('should not release an event that already has a reply', async () => {
    const inboundEventRepository = new InboundEventInMemoryRepository()
    const inboundEventService = new InboundEventService(inboundEventRepository)
    await inboundEventService.begin(inboundEventKey)
    await inboundEventService.recordReply(inboundEventKey, 'reply-message-1')

    await inboundEventService.release(inboundEventKey)

    expect((await inboundEventRepository.findOne(inboundEventKey))?.status).toBe(InboundEventStatusEnum.REPLIED)
  })
})
