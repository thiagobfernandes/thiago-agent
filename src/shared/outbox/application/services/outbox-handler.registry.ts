import { Injectable } from '@nestjs/common'
import { OutboxHandlerOutcomeEnum } from '../../domain/outbox-handler-outcome.enum.js'
import { OutboxMessageEntity } from '../../domain/outbox-message.entity.js'

export type OutboxHandlerType = (outboxMessageEntity: OutboxMessageEntity) => Promise<OutboxHandlerOutcomeEnum>

// Cada módulo registra o próprio destino (trello, slack...) no onModuleInit: o kernel não conhece integrações.
@Injectable()
export class OutboxHandlerRegistry {
  private readonly handlersByTarget = new Map<string, OutboxHandlerType>()

  register(target: string, outboxHandler: OutboxHandlerType): void {
    this.handlersByTarget.set(target, outboxHandler)
  }

  find(target: string): OutboxHandlerType | undefined {
    return this.handlersByTarget.get(target)
  }
}
