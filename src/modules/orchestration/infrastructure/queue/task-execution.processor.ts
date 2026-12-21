import { TransientStepError } from '../../application/workflows/workflow-journal.js'
import { Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { Job, DelayedError } from 'bullmq'
import { CardPendingError } from '../../../project-management/index.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { TASK_QUEUE_NAME } from '../../../tasks/index.js'
import type { TaskJobDataType } from '../../../tasks/index.js'
import { AgentUsageLimitError } from '../../../../shared/agent-kit/domain/agent-usage-limit.error.js'
import { buildUsageLimitResumeAt } from '../../application/builders/usage-limit-pause-message.builder.js'
import { ExecuteTaskUseCase } from '../../application/use-cases/execute-task.use-case.js'
import { TaskRetryScheduledError } from '../../application/errors/task-retry-scheduled.error.js'
import { OrchestrationEnvironmentSchema } from '../orchestration-environment.schema.js'

@Processor(TASK_QUEUE_NAME, { concurrency: createEnvironment(OrchestrationEnvironmentSchema).PROJECT_MAX_CONCURRENCY })
export class TaskExecutionProcessor extends WorkerHost {
  private readonly logger = new Logger(TaskExecutionProcessor.name)
  private readonly environment = createEnvironment(OrchestrationEnvironmentSchema)

  constructor(private readonly executeTaskUseCase: ExecuteTaskUseCase) {
    super()
  }

  async process(job: Job<TaskJobDataType>, token?: string): Promise<void> {
    return CorrelationContext.run({ jobId: job.id, taskId: job.data.taskId }, () => this.executeJob(job, token))
  }

  private async executeJob(job: Job<TaskJobDataType>, token?: string): Promise<void> {
    const startedAt = Date.now()
    this.logger.log({ event: LogEventEnum.JOB_STARTED, message: 'task execution job started' })
    try {
      await this.executeTaskUseCase.execute({
        taskId: job.data.taskId,
        retryCount: job.attemptsStarted - 1,
        pausedForUsageLimit: job.data.pausedForUsageLimit,
        resumeRequested: job.data.resumeRequested,
        reopenReview: job.data.reopenReview,
        workspacePath: this.environment.AGENT_WORKSPACE_PATH,
      })
      this.logger.log({ event: LogEventEnum.JOB_FINISHED, durationMs: Date.now() - startedAt })
    } catch (error) {
      if (error instanceof AgentUsageLimitError) return this.delayUntilUsageLimitResets(job, error, token)
      if (error instanceof TaskRetryScheduledError) return this.delayAutomaticRetry(job, error, token)
      if (error instanceof CardPendingError || (error instanceof TransientStepError && job.attemptsStarted <= 3)) {
        // A primeira espera pelo próprio outbox não é uma indisponibilidade do Trello.
        const delay = error instanceof CardPendingError && error.movementPending ? 2000 : Math.min(300_000, 15_000 * 2 ** Math.min(5, job.attemptsStarted))
        await job.moveToDelayed(Date.now() + delay, token)
        throw new DelayedError()
      }
      this.logger.error({ event: LogEventEnum.JOB_FAILED, durationMs: Date.now() - startedAt, error })
      throw error
    }
  }

  // A retomada pedida pelo dono já foi preparada na primeira execução: a nova tentativa só continua pelo diário.
  private async delayAutomaticRetry(job: Job<TaskJobDataType>, taskRetryScheduledError: TaskRetryScheduledError, token?: string): Promise<never> {
    this.logger.warn({
      event: LogEventEnum.JOB_DELAYED_AUTOMATIC_RETRY,
      message: 'task scheduled for automatic retry',
      delayMs: taskRetryScheduledError.delayMs,
    })
    await job.updateData({ taskId: job.data.taskId, pausedForUsageLimit: job.data.pausedForUsageLimit })
    await job.moveToDelayed(Date.now() + taskRetryScheduledError.delayMs, token)
    throw new DelayedError()
  }

  private async delayUntilUsageLimitResets(job: Job<TaskJobDataType>, usageLimitError: AgentUsageLimitError, token?: string): Promise<never> {
    const resumeAt = buildUsageLimitResumeAt(usageLimitError.resetsAt, new Date())
    this.logger.warn({ event: LogEventEnum.JOB_DELAYED_USAGE_LIMIT, message: 'task paused until usage limit resets', resumeAt: resumeAt.toISOString() })
    await job.updateData({ ...job.data, pausedForUsageLimit: true })
    await job.moveToDelayed(resumeAt.getTime(), token)
    throw new DelayedError()
  }
}
