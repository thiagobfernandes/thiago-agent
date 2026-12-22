import { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'
import { ConversationMessageRoleEnum } from '../../domain/enums/conversation-message-role.enum.js'
import { ConversationHistoryService } from './conversation-history.service.js'

describe('ConversationHistoryService.findMessagesAfter', () => {
  const messages = Array.from({ length: 5 }, (_, index) =>
    ConversationMessageEntity.create({ conversationId: 'conversation-1', role: ConversationMessageRoleEnum.REQUESTER, text: 'm' + index }),
  )
  const conversationMessageRepository = { findMany: vi.fn(async () => [messages, messages.length]) }
  const conversationHistory = new ConversationHistoryService({} as never, conversationMessageRepository as never)

  it('should read from the marker time, oldest first, and drop the marker message and the ones before it', async () => {
    const marker = { toMessageId: messages[1].id, toMessageAt: messages[1].createdAt }
    const found = await conversationHistory.findMessagesAfter('conversation-1', marker, 2)
    expect(found.map((message) => message.text)).toEqual(['m2', 'm3'])
    expect(conversationMessageRepository.findMany).toHaveBeenCalledWith({
      filter: { conversationId: 'conversation-1', createdAt: { from: marker.toMessageAt } },
      order: { createdAt: 'ASC' },
      page: 1,
      pageSize: 3,
    })
  })

  it('should start from the beginning without a marker', async () => {
    expect((await conversationHistory.findMessagesAfter('conversation-1', undefined, 3)).map((message) => message.text)).toEqual(['m0', 'm1', 'm2'])
  })
})
