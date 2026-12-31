import { randomUUID } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { InboundEventStatusEnum } from '../../domain/enums/inbound-event-status.enum.js'
import { InboundEventRepositoryPort } from '../../domain/ports/inbound-event.repository.port.js'
import type { InboundEventKeyType } from '../../domain/types/inbound-event.type.js'

// Reserva do evento além disso é tida como presa (processo travado) e pode ser retomada.
const CLAIM_LEASE_MS = 15 * 60_000

export type InboundEventDecisionType =
  // Processar: evento novo, ou retomado depois de falha/queda (requestMessageId = pedido já gravado no histórico).
  | { kind: 'process'; requestMessageId?: string }
  // A resposta já está no histórico, mas o envio não foi confirmado: reenviar a mesma, sem decidir de novo.
  | { kind: 'replay'; replyMessageId: string }
  // Já respondido e enviado, ou em processamento agora por este processo.
  | { kind: 'skip' }

// Entrega de canal é pelo menos uma vez. Isto garante um efeito lógico por evento; o reenvio da resposta pode repetir
// uma mensagem se a queda acontecer entre o envio e a confirmação (não há como saber se o WhatsApp entregou).
@Injectable()
export class InboundEventService {
  private readonly logger = new Logger(InboundEventService.name)
  // Um id por processo: reserva de outro id é de um processo que caiu (o app roda em instância única no pm2).
  private readonly processInstanceId = randomUUID()

  constructor(private readonly inboundEventRepository: InboundEventRepositoryPort) {}

  async begin(inboundEventKey: InboundEventKeyType): Promise<InboundEventDecisionType> {
    if (await this.inboundEventRepository.claim(inboundEventKey, this.processInstanceId)) return { kind: 'process' }
    const inboundEvent = await this.inboundEventRepository.findOne(inboundEventKey)
    if (inboundEvent?.status === InboundEventStatusEnum.REPLIED && inboundEvent.replyMessageId) {
      this.logger.warn({ event: LogEventEnum.CONVERSATION_EVENT_REPLAYED })
      return { kind: 'replay', replyMessageId: inboundEvent.replyMessageId }
    }
    if (inboundEvent && inboundEvent.status !== InboundEventStatusEnum.SENT && (await this.takeOver(inboundEventKey))) {
      this.logger.warn({ event: LogEventEnum.CONVERSATION_EVENT_RESUMED, status: inboundEvent.status })
      return { kind: 'process', requestMessageId: inboundEvent.requestMessageId }
    }
    this.logger.log({ event: LogEventEnum.CONVERSATION_EVENT_DUPLICATE, status: inboundEvent?.status })
    return { kind: 'skip' }
  }

  async recordRequest(inboundEventKey: InboundEventKeyType, requestMessageId: string): Promise<void> {
    await this.inboundEventRepository.recordRequest(inboundEventKey, requestMessageId)
  }

  // Chamado na mesma transação que grava a resposta no histórico.
  async recordReply(inboundEventKey: InboundEventKeyType, replyMessageId: string, studioDemandId?: string): Promise<void> {
    await this.inboundEventRepository.recordReply(inboundEventKey, replyMessageId, studioDemandId)
  }

  async markSent(inboundEventKey: InboundEventKeyType): Promise<void> {
    await this.inboundEventRepository.markSent(inboundEventKey)
  }

  // Falha antes de gravar a resposta: a reserva não pode prender a próxima entrega do mesmo evento.
  async release(inboundEventKey: InboundEventKeyType): Promise<void> {
    await this.inboundEventRepository.release(inboundEventKey)
  }

  private async takeOver(inboundEventKey: InboundEventKeyType): Promise<boolean> {
    return this.inboundEventRepository.takeOver(inboundEventKey, this.processInstanceId, new Date(Date.now() - CLAIM_LEASE_MS))
  }
}
