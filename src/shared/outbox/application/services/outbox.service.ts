import { Injectable, Logger } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../application/ports/unit-of-work.port.js'
import { LogEventEnum } from '../../../observability/logger/log-event.enum.js'
import { CreateOutboxMessagePropsType, OutboxMessageEntity } from '../../domain/outbox-message.entity.js'
import { OutboxRepositoryPort } from '../ports/outbox.repository.port.js'
import { OutboxTriggerPort } from '../ports/outbox-trigger.port.js'

@Injectable()
export class OutboxService {
  private readonly logger = new Logger(OutboxService.name)

  constructor(
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly outboxRepository: OutboxRepositoryPort,
    private readonly outboxTrigger: OutboxTriggerPort,
  ) {}

  // Grava na mesma transação do estado que originou a entrega; o disparo imediato só acontece depois do commit.
  async enqueue(createOutboxMessageProps: CreateOutboxMessagePropsType): Promise<void> {
    await this.outboxRepository.enqueue(OutboxMessageEntity.create(createOutboxMessageProps))
    await this.unitOfWork.afterCommit(() => this.triggerSafely())
  }

  async findLatestDelivery(keyPrefix: string): Promise<OutboxMessageEntity | undefined> {
    return this.outboxRepository.findLatestByKeyPrefix(keyPrefix)
  }

  // Sem Redis a entrega não se perde: a varredura periódica pega a linha pendente depois.
  private async triggerSafely(): Promise<void> {
    try {
      await this.outboxTrigger.trigger()
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.OUTBOX_TRIGGER_FAILED, error })
    }
  }
}
