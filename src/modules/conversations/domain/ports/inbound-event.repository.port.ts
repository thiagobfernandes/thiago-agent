import type { InboundEventKeyType, InboundEventType } from '../types/inbound-event.type.js'

// Operações atômicas, não CRUD: a reserva e a retomada precisam valer com dois consumidores ao mesmo tempo.
export abstract class InboundEventRepositoryPort {
  // true = este processo reservou o evento agora (não existia).
  abstract claim(inboundEventKey: InboundEventKeyType, claimedBy: string): Promise<boolean>
  // true = este processo assumiu um evento que falhou, ficou de outro processo ou passou do prazo.
  abstract takeOver(inboundEventKey: InboundEventKeyType, claimedBy: string, staleBefore: Date): Promise<boolean>
  abstract findOne(inboundEventKey: InboundEventKeyType): Promise<InboundEventType | undefined>
  abstract recordRequest(inboundEventKey: InboundEventKeyType, requestMessageId: string): Promise<void>
  abstract recordReply(inboundEventKey: InboundEventKeyType, replyMessageId: string, studioDemandId?: string): Promise<void>
  abstract markSent(inboundEventKey: InboundEventKeyType): Promise<void>
  abstract release(inboundEventKey: InboundEventKeyType): Promise<void>
}
