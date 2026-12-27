import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger, OnApplicationBootstrap } from '@nestjs/common'
import { Queue } from 'bullmq'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { ExecutionWatchdogService } from '../../application/services/execution-watchdog.service.js'
import { ExecutionHealthEnvironmentSchema } from '../execution-health-environment.schema.js'

export const EXECUTION_WATCHDOG_QUEUE = 'execution-watchdog'
const WATCHDOG_SCHEDULER_ID = 'execution-watchdog-sweep'

// O agendador do BullMQ garante uma varredura por intervalo mesmo com mais de um processo. A primeira roda na inicialização.
@Processor(EXECUTION_WATCHDOG_QUEUE, { concurrency: 1 })
export class ExecutionWatchdogProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger(ExecutionWatchdogProcessor.name)
  private readonly environment = createEnvironment(ExecutionHealthEnvironmentSchema)

  constructor(
    @InjectQueue(EXECUTION_WATCHDOG_QUEUE) private readonly watchdogQueue: Queue,
    private readonly executionWatchdog: ExecutionWatchdogService,
  ) {
    super()
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.environment.EXECUTION_WATCHDOG_ENABLED) {
      await this.watchdogQueue.removeJobScheduler(WATCHDOG_SCHEDULER_ID)
      return
    }
    await this.watchdogQueue.upsertJobScheduler(
      WATCHDOG_SCHEDULER_ID,
      { every: this.environment.EXECUTION_WATCHDOG_INTERVAL_MS },
      { name: 'sweep', opts: { removeOnComplete: true, removeOnFail: 20 } },
    )
  }

  async process(): Promise<void> {
    if (!this.environment.EXECUTION_WATCHDOG_ENABLED) return
    try {
      await this.executionWatchdog.sweep()
    } catch (error) {
      this.logger.error({ event: LogEventEnum.EXECUTION_WATCHDOG_FAILED, error })
      throw error
    }
  }
}
