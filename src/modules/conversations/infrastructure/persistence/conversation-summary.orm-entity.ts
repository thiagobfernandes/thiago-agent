import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import type { ConversationSummaryType } from '../../domain/types/conversation-summary.type.js'

@Entity('conversation_summaries')
// Reprocessar o mesmo intervalo não cria outro resumo (nem fatos de novo).
@Index('idx_conversation_summaries_conversation_id_scope_to_message_id', ['conversationId', 'scope', 'toMessageId'], { unique: true })
@Index('idx_conversation_summaries_conversation_id_to_message_at', ['conversationId', 'toMessageAt'])
export class ConversationSummaryOrmEntity {
  @PrimaryColumn('uuid', { name: 'id' })
  id: string

  @Column({ type: 'uuid', name: 'conversation_id' })
  conversationId: string

  @Column({ type: 'text', name: 'owner_id' })
  ownerId: string

  @Column({ type: 'enum', enum: MemoryAccountEnum, enumName: 'memory_account_enum', name: 'account' })
  account: MemoryAccountEnum

  @Column({ type: 'text', name: 'scope' })
  scope: string

  @Column({ type: 'uuid', name: 'from_message_id' })
  fromMessageId: string

  @Column({ type: 'uuid', name: 'to_message_id' })
  toMessageId: string

  @Column({ type: 'timestamptz', name: 'from_message_at' })
  fromMessageAt: Date

  @Column({ type: 'timestamptz', name: 'to_message_at' })
  toMessageAt: Date

  @Column({ type: 'integer', name: 'message_count' })
  messageCount: number

  @Column({ type: 'text', name: 'summary' })
  summary: string

  @Column({ type: 'timestamptz', name: 'processed_at' })
  processedAt: Date

  static fromModel(conversationSummary: ConversationSummaryType): ConversationSummaryOrmEntity {
    return Object.assign(new ConversationSummaryOrmEntity(), {
      id: conversationSummary.id,
      conversationId: conversationSummary.conversationId,
      ownerId: conversationSummary.ownerId,
      account: conversationSummary.account,
      scope: conversationSummary.scope,
      fromMessageId: conversationSummary.fromMessageId,
      toMessageId: conversationSummary.toMessageId,
      fromMessageAt: conversationSummary.fromMessageAt,
      toMessageAt: conversationSummary.toMessageAt,
      messageCount: conversationSummary.messageCount,
      summary: conversationSummary.summary,
      processedAt: conversationSummary.processedAt,
    })
  }

  toModel(): ConversationSummaryType {
    return {
      id: this.id,
      conversationId: this.conversationId,
      ownerId: this.ownerId,
      account: this.account,
      scope: this.scope,
      fromMessageId: this.fromMessageId,
      toMessageId: this.toMessageId,
      fromMessageAt: this.fromMessageAt,
      toMessageAt: this.toMessageAt,
      messageCount: this.messageCount,
      summary: this.summary,
      processedAt: this.processedAt,
    }
  }
}
