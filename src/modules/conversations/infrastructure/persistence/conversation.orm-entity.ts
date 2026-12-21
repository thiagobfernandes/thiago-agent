import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { ConversationEntity } from '../../domain/entities/conversation.entity.js'
import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'
import { ConversationStatusEnum } from '../../domain/enums/conversation-status.enum.js'

@Entity('conversations')
@Index('idx_conversations_channel_requester_id', ['channel', 'requesterId'], { unique: true })
export class ConversationOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'enum', enum: ConversationChannelEnum, name: 'channel' })
  channel: ConversationChannelEnum

  @Column({ type: 'text', name: 'requester_id' })
  requesterId: string

  @Column({ type: 'enum', enum: ConversationStatusEnum, name: 'status' })
  status: ConversationStatusEnum

  @Column({ type: 'text', name: 'pending_plan', nullable: true })
  pendingPlan: string | null

  @Column({ type: 'jsonb', name: 'pending_project', nullable: true })
  pendingProject: ConversationEntity['pendingProject'] | null

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date

  static fromModel(conversationEntity: ConversationEntity): ConversationOrmEntity {
    const conversationProps = conversationEntity.toProps()
    const conversationOrmEntity = new ConversationOrmEntity()
    conversationOrmEntity.id = conversationProps.id
    conversationOrmEntity.channel = conversationProps.channel
    conversationOrmEntity.requesterId = conversationProps.requesterId
    conversationOrmEntity.status = conversationProps.status
    conversationOrmEntity.pendingProject = conversationProps.pendingProject ?? null
    conversationOrmEntity.pendingPlan = conversationProps.pendingPlan ?? null
    conversationOrmEntity.createdAt = conversationProps.createdAt
    conversationOrmEntity.updatedAt = conversationProps.updatedAt
    return conversationOrmEntity
  }

  toModel(): ConversationEntity {
    return ConversationEntity.restore({
      id: this.id,
      channel: this.channel,
      requesterId: this.requesterId,
      status: this.status,
      pendingProject: this.pendingProject ?? undefined,
      pendingPlan: this.pendingPlan ?? undefined,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    })
  }
}
