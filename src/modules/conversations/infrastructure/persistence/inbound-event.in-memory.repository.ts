import { InboundEventStatusEnum } from '../../domain/enums/inbound-event-status.enum.js'
import { InboundEventRepositoryPort } from '../../domain/ports/inbound-event.repository.port.js'
import type { InboundEventKeyType, InboundEventType } from '../../domain/types/inbound-event.type.js'

// Mesma semântica do adapter TypeORM (reserva única, retomada condicional), para testes sem banco. Cada operação é
// síncrona entre awaits, como uma instrução SQL atômica.
export class InboundEventInMemoryRepository extends InboundEventRepositoryPort {
  readonly events = new Map<string, InboundEventType>()

  async claim(inboundEventKey: InboundEventKeyType, claimedBy: string): Promise<boolean> {
    const key = buildKey(inboundEventKey)
    if (this.events.has(key)) return false
    this.events.set(key, { ...inboundEventKey, status: InboundEventStatusEnum.PROCESSING, claimedBy, claimedAt: new Date() })
    return true
  }

  async takeOver(inboundEventKey: InboundEventKeyType, claimedBy: string, staleBefore: Date): Promise<boolean> {
    const inboundEvent = this.events.get(buildKey(inboundEventKey))
    if (!inboundEvent || !isTakeable(inboundEvent, claimedBy, staleBefore)) return false
    Object.assign(inboundEvent, { status: InboundEventStatusEnum.PROCESSING, claimedBy, claimedAt: new Date() })
    return true
  }

  async findOne(inboundEventKey: InboundEventKeyType): Promise<InboundEventType | undefined> {
    const inboundEvent = this.events.get(buildKey(inboundEventKey))
    return inboundEvent && { ...inboundEvent }
  }

  async recordRequest(inboundEventKey: InboundEventKeyType, requestMessageId: string): Promise<void> {
    this.update(inboundEventKey, { requestMessageId })
  }

  async recordReply(inboundEventKey: InboundEventKeyType, replyMessageId: string, studioDemandId?: string): Promise<void> {
    this.update(inboundEventKey, { replyMessageId, studioDemandId, status: InboundEventStatusEnum.REPLIED })
  }

  async markSent(inboundEventKey: InboundEventKeyType): Promise<void> {
    this.update(inboundEventKey, { status: InboundEventStatusEnum.SENT })
  }

  async release(inboundEventKey: InboundEventKeyType): Promise<void> {
    if (this.events.get(buildKey(inboundEventKey))?.status === InboundEventStatusEnum.PROCESSING)
      this.update(inboundEventKey, { status: InboundEventStatusEnum.FAILED })
  }

  private update(inboundEventKey: InboundEventKeyType, changes: Partial<InboundEventType>): void {
    const inboundEvent = this.events.get(buildKey(inboundEventKey))
    if (inboundEvent) Object.assign(inboundEvent, changes)
  }
}

function buildKey({ channel, requesterId, eventId }: InboundEventKeyType): string {
  return [channel, requesterId, eventId].join('|')
}

function isTakeable(inboundEvent: InboundEventType, claimedBy: string, staleBefore: Date): boolean {
  if (inboundEvent.status === InboundEventStatusEnum.FAILED) return true
  return inboundEvent.status === InboundEventStatusEnum.PROCESSING && (inboundEvent.claimedBy !== claimedBy || inboundEvent.claimedAt < staleBefore)
}
