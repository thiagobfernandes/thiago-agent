import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { parseRequestEnvelope, type ReceivedDocumentType } from '../../../../shared/agent-kit/domain/request-envelope.js'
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

  // O documento fica guardado inteiro na mensagem, mas histórico, resumo e memória leem só a citação dele.
  get text(): string {
    if (!this.isFromRequester()) return this.props.text
    const { instruction, document } = parseRequestEnvelope(this.props.text)
    return document ? `${instruction}\n[documento recebido: ${document.fileName}]` : this.props.text
  }

  get document(): ReceivedDocumentType | undefined {
    return this.isFromRequester() ? parseRequestEnvelope(this.props.text).document : undefined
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
