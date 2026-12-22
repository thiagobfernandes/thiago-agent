import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'
import { ConversationMessageRoleEnum } from '../../domain/enums/conversation-message-role.enum.js'

@Entity('conversation_messages')
@Index('idx_conversation_messages_conversation_id_created_at', ['conversationId', 'createdAt'])
@Index('idx_conversation_messages_task_id', ['taskId'])
export class ConversationMessageOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'uuid', name: 'conversation_id' })
  conversationId: string

  @Column({ type: 'enum', enum: ConversationMessageRoleEnum, name: 'role' })
  role: ConversationMessageRoleEnum

  @Column({ type: 'text', name: 'text' })
  text: string

  @Column({ type: 'uuid', name: 'task_id', nullable: true })
  taskId: string | null

  // Nullable: mensagens antigas ficam sem marca e caem no filtro por citação do projeto.
  @Column({ type: 'text', name: 'context_project', nullable: true })
  contextProject: string | null

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  static fromModel(conversationMessageEntity: ConversationMessageEntity): ConversationMessageOrmEntity {
    const conversationMessageProps = conversationMessageEntity.toProps()
    const conversationMessageOrmEntity = new ConversationMessageOrmEntity()
    conversationMessageOrmEntity.id = conversationMessageProps.id
    conversationMessageOrmEntity.conversationId = conversationMessageProps.conversationId
    conversationMessageOrmEntity.role = conversationMessageProps.role
    conversationMessageOrmEntity.text = conversationMessageProps.text
    conversationMessageOrmEntity.taskId = conversationMessageProps.taskId ?? null
    conversationMessageOrmEntity.contextProject = conversationMessageProps.contextProject ?? null
    conversationMessageOrmEntity.createdAt = conversationMessageProps.createdAt
    return conversationMessageOrmEntity
  }

  toModel(): ConversationMessageEntity {
    return ConversationMessageEntity.restore({
      id: this.id,
      conversationId: this.conversationId,
      role: this.role,
      text: this.text,
      taskId: this.taskId ?? undefined,
      contextProject: this.contextProject ?? undefined,
      createdAt: this.createdAt,
    })
  }
}
