import { Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { createEnvironment } from '../../infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../observability/logger/log-event.enum.js'
import { OutboxDispatcherService } from '../application/services/outbox-dispatcher.service.js'
import { OUTBOX_QUEUE_NAME } from './outbox-queue.constant.js'
import { OutboxEnvironmentSchema } from './outbox-environment.schema.js'

// Os comandos de terminal (trello:setup, slack:setup...) desligam o worker: só o app entrega o outbox.
@Processor(OUTBOX_QUEUE_NAME, { concurrency: 1, autorun: createEnvironment(OutboxEnvironmentSchema).OUTBOX_WORKER_ENABLED })
export class OutboxProcessor extends WorkerHost {
  private readonly logger = new Logger(OutboxProcessor.name)

  constructor(private readonly outboxDispatcher: OutboxDispatcherService) {
    super()
  }

  async process(): Promise<void> {
    const dispatchedCount = await this.outboxDispatcher.dispatchDue()
    if (dispatchedCount > 0) this.logger.debug({ event: LogEventEnum.OUTBOX_DISPATCHED, count: dispatchedCount })
  }
}
