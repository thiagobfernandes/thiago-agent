import { InjectQueue } from '@nestjs/bullmq'
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common'
import { Queue } from 'bullmq'
import { createEnvironment } from '../../infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../observability/logger/log-event.enum.js'
import { OutboxTriggerPort } from '../application/ports/outbox-trigger.port.js'
import { OUTBOX_DISPATCH_JOB_ID, OUTBOX_DISPATCH_JOB_NAME, OUTBOX_QUEUE_NAME, OUTBOX_SWEEP_SCHEDULER_ID } from './outbox-queue.constant.js'
import { OutboxEnvironmentSchema } from './outbox-environment.schema.js'

@Injectable()
export class OutboxTriggerBullmqAdapter extends OutboxTriggerPort implements OnApplicationBootstrap {
  private readonly logger = new Logger(OutboxTriggerBullmqAdapter.name)
  private readonly environment = createEnvironment(OutboxEnvironmentSchema)

  constructor(@InjectQueue(OUTBOX_QUEUE_NAME) private readonly outboxQueue: Queue) {
    super()
  }

  // A varredura periódica cobre reinício do processo, Redis fora no momento do commit e retentativas agendadas.
  async onApplicationBootstrap(): Promise<void> {
    if (!this.environment.OUTBOX_WORKER_ENABLED) return
    try {
      await this.outboxQueue.setGlobalConcurrency(1)
      await this.outboxQueue.upsertJobScheduler(OUTBOX_SWEEP_SCHEDULER_ID, { every: this.environment.OUTBOX_SWEEP_INTERVAL_MS }, { name: OUTBOX_DISPATCH_JOB_NAME })
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.OUTBOX_TRIGGER_FAILED, error })
    }
  }

  // jobId fixo: vários commits seguidos viram uma única varredura pendente.
  async trigger(): Promise<void> {
    await this.outboxQueue.add(OUTBOX_DISPATCH_JOB_NAME, {}, { jobId: OUTBOX_DISPATCH_JOB_ID, removeOnComplete: true, removeOnFail: true })
  }
}
