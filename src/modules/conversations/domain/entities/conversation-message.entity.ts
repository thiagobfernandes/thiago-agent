import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { ConversationMessageRoleEnum } from '../enums/conversation-message-role.enum.js'

export type ConversationMessagePropsType = {
  id: string
  conversationId: string
  role: ConversationMessageRoleEnum
  text: string
  taskId?: string
  // Slug do projeto protegido em cuja rodada a mensagem foi trocada. Sem valor = rodada pessoal ou mensagem anterior à marcação.
  contextProject?: string
  createdAt: Date
}

export type CreateConversationMessagePropsType = Pick<ConversationMessagePropsType, 'conversationId' | 'role' | 'text' | 'taskId' | 'contextProject'>

export class ConversationMessageEntity extends BaseEntity<ConversationMessagePropsType> {
  private constructor(conversationMessageProps: ConversationMessagePropsType) {
    super(conversationMessageProps)
  }

  static create(createConversationMessageProps: CreateConversationMessagePropsType): ConversationMessageEntity {
    return new ConversationMessageEntity({ ...createConversationMessageProps, id: randomUUID(), createdAt: new Date() })
  }

  static restore(conversationMessageProps: ConversationMessagePropsType): ConversationMessageEntity {
    return new ConversationMessageEntity({ ...conversationMessageProps })
  }

  get conversationId(): string {
    return this.props.conversationId
  }

  get role(): ConversationMessageRoleEnum {
    return this.props.role
  }

  get text(): string {
    return this.props.text
  }

  get taskId(): string | undefined {
    return this.props.taskId
  }

  get contextProject(): string | undefined {
    return this.props.contextProject
  }

  isFromRequester(): boolean {
    return this.props.role === ConversationMessageRoleEnum.REQUESTER
  }
}
