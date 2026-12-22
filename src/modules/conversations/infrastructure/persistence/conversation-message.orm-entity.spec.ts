import { describe, expect, it } from 'vitest'
import { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'
import { ConversationMessageRoleEnum } from '../../domain/enums/conversation-message-role.enum.js'
import { ConversationMessageOrmEntity } from './conversation-message.orm-entity.js'

describe('ConversationMessageOrmEntity', () => {
  it('should keep the project scope of the message across persistence so a restart filters the same way', () => {
    const conversationMessageEntity = ConversationMessageEntity.create({
      conversationId: crypto.randomUUID(),
      role: ConversationMessageRoleEnum.REQUESTER,
      text: 'e a orbita?',
      contextProject: 'orbita',
    })

    const conversationMessageOrmEntity = ConversationMessageOrmEntity.fromModel(conversationMessageEntity)

    expect(conversationMessageOrmEntity.contextProject).toBe('orbita')
    expect(conversationMessageOrmEntity.toModel().contextProject).toBe('orbita')
  })

  it('should map a message without scope to null and back to undefined', () => {
    const conversationMessageEntity = ConversationMessageEntity.create({
      conversationId: crypto.randomUUID(),
      role: ConversationMessageRoleEnum.ASSISTANT,
      text: 'bom dia',
    })

    const conversationMessageOrmEntity = ConversationMessageOrmEntity.fromModel(conversationMessageEntity)

    expect(conversationMessageOrmEntity.contextProject).toBeNull()
    expect(conversationMessageOrmEntity.toModel().contextProject).toBeUndefined()
  })
})
