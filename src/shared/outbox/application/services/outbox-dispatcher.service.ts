import { Injectable, Logger } from '@nestjs/common'
import { createEnvironment } from '../../../infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../observability/logger/log-event.enum.js'
import { redactSecretText } from '../../../application/secret-text.redactor.js'
import { OutboxHandlerOutcomeEnum } from '../../domain/outbox-handler-outcome.enum.js'
import { OutboxMessageEntity } from '../../domain/outbox-message.entity.js'
import { OutboxEnvironmentSchema } from '../../infrastructure/outbox-environment.schema.js'
import { OutboxRepositoryPort } from '../ports/outbox.repository.port.js'
import { OutboxHandlerRegistry } from './outbox-handler.registry.js'

const DISPATCH_BATCH_SIZE = 50
const UNKNOWN_ERROR = 'unknown error'

@Injectable()
export class OutboxDispatcherService {
  private readonly logger = new Logger(OutboxDispatcherService.name)
  private readonly environment = createEnvironment(OutboxEnvironmentSchema)

  constructor(
    private readonly outboxRepository: OutboxRepositoryPort,
    private readonly outboxHandlerRegistry: OutboxHandlerRegistry,
  ) {}

  async dispatchDue(now: Date = new Date()): Promise<number> {
    const dueMessages = await this.outboxRepository.findDue(now, DISPATCH_BATCH_SIZE)
    for (const outboxMessageEntity of dueMessages) {
      await this.dispatch(outboxMessageEntity)
    }
    return dueMessages.length
  }

  // Sequencial: as entregas de uma mesma tarefa chegam na ordem em que foram geradas.
  private async dispatch(outboxMessageEntity: OutboxMessageEntity): Promise<void> {
    try {
      const outcome = await this.runHandler(outboxMessageEntity)
      if (outcome === OutboxHandlerOutcomeEnum.SKIPPED) outboxMessageEntity.markSkipped('integration disabled or not linked')
      else outboxMessageEntity.markDone()
    } catch (error) {
      this.registerFailure(outboxMessageEntity, error)
    }
    await this.outboxRepository.save(outboxMessageEntity)
  }

  private async runHandler(outboxMessageEntity: OutboxMessageEntity): Promise<OutboxHandlerOutcomeEnum> {
    const outboxHandler = this.outboxHandlerRegistry.find(outboxMessageEntity.target)
    if (!outboxHandler) throw new Error(`no handler for target ${outboxMessageEntity.target}`)
    return outboxHandler(outboxMessageEntity)
  }

  private registerFailure(outboxMessageEntity: OutboxMessageEntity, error: unknown): void {
    const errorMessage = redactSecretText(error instanceof Error ? error.message : UNKNOWN_ERROR)
    const durable = [
      'trello:card.sync',
      'trello:card.comment',
      'task-queue:enqueue',
      'task-queue:resume',
      'task-queue:recover',
      'tbfernandes:task.sync',
    ].includes(outboxMessageEntity.target + ':' + outboxMessageEntity.operation)
    outboxMessageEntity.registerFailure(errorMessage, durable ? Number.MAX_SAFE_INTEGER : this.environment.OUTBOX_MAX_ATTEMPTS)
    this.logger.warn({
      event: LogEventEnum.OUTBOX_DELIVERY_FAILED,
      target: outboxMessageEntity.target,
      operation: outboxMessageEntity.operation,
      attempt: outboxMessageEntity.attempts,
      status: outboxMessageEntity.status,
      error: errorMessage,
    })
  }
}
