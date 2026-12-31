import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'
import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'
import { InboundEventStatusEnum } from '../../domain/enums/inbound-event-status.enum.js'
import type { InboundEventType } from '../../domain/types/inbound-event.type.js'

// Criados por scripts/studio-*.sql; synchronize: false impede o TypeORM de apagá-los na subida.
@Index('studio_inbound_request', { synchronize: false })
@Index('studio_inbound_reply', { synchronize: false })
@Entity('inbound_events')
@Index('idx_inbound_events_channel_requester_id_event_id', ['channel', 'requesterId', 'eventId'], { unique: true })
export class InboundEventOrmEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id: string

  @Column({ type: 'enum', enum: ConversationChannelEnum, name: 'channel' })
  channel: ConversationChannelEnum

  @Column({ type: 'text', name: 'requester_id' })
  requesterId: string

  @Column({ type: 'text', name: 'event_id' })
  eventId: string

  @Column({ type: 'enum', enum: InboundEventStatusEnum, name: 'status' })
  status: InboundEventStatusEnum

  @Column({ type: 'text', name: 'claimed_by' })
  claimedBy: string

  @Column({ type: 'timestamptz', name: 'claimed_at' })
  claimedAt: Date

  @Column({ type: 'uuid', name: 'request_message_id', nullable: true })
  requestMessageId: string | null

  @Column({ type: 'uuid', name: 'reply_message_id', nullable: true })
  replyMessageId: string | null

  @Column({ type: 'uuid', name: 'studio_demand_id', nullable: true })
  studioDemandId: string | null

  toModel(): InboundEventType {
    return {
      channel: this.channel,
      requesterId: this.requesterId,
      eventId: this.eventId,
      status: this.status,
      claimedBy: this.claimedBy,
      claimedAt: this.claimedAt,
      requestMessageId: this.requestMessageId ?? undefined,
      studioDemandId: this.studioDemandId ?? undefined,
      replyMessageId: this.replyMessageId ?? undefined,
    }
  }
}
