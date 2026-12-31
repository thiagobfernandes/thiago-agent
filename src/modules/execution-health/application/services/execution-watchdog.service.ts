import { randomUUID } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { OutboxService } from '../../../../shared/outbox/index.js'
import { UnsentQuestionResendService } from '../../../project-management/index.js'
import { FindTaskJobStateUseCase, TASK_RECOVER_OPERATION } from '../../../tasks/index.js'
import { ExecutionConditionEnum as Condition } from '../../domain/enums/execution-condition.enum.js'
import { ExecutionRecoveryActionEnum as Action } from '../../domain/enums/execution-recovery-action.enum.js'
import { ExecutionHealthRepositoryPort } from '../../domain/ports/execution-health.repository.port.js'
import type { ExecutionHealthType, ExecutionSnapshotType } from '../../domain/types/execution-health.type.js'
import { buildExecutionHealthLimits, ExecutionHealthEnvironmentSchema } from '../../infrastructure/execution-health-environment.schema.js'
import { classifyExecution } from '../builders/execution-condition.classifier.js'
import { buildEscalationText, ORPHAN_REASON } from '../builders/execution-alert.builder.js'

const HOUR_MS = 3_600_000

export type WatchdogSummaryType = { checked: number; recovered: number; escalated: number; interruptedAgents: number; resentQuestions: number }

// Vigia determinístico: nenhum modelo decide aqui. Só recoloca na fila o que não tem job; nunca mata nem cancela.
@Injectable()
export class ExecutionWatchdogService {
  private readonly logger = new Logger(ExecutionWatchdogService.name)
  private readonly environment = createEnvironment(ExecutionHealthEnvironmentSchema)
  private readonly limits = buildExecutionHealthLimits(this.environment)

  constructor(
    private readonly executionHealthRepository: ExecutionHealthRepositoryPort,
    private readonly findTaskJobState: FindTaskJobStateUseCase,
    private readonly outbox: OutboxService,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly unsentQuestionResend?: UnsentQuestionResendService,
  ) {}

  async sweep(now = new Date()): Promise<WatchdogSummaryType> {
    const interruptedAgents = await this.interruptStaleAgents(now)
    const openExecutions = await this.executionHealthRepository.findOpenExecutions()
    const resentQuestions = await this.resendQuestionsSafely(now)
    const watchdogSummary: WatchdogSummaryType = { checked: openExecutions.length, recovered: 0, escalated: 0, interruptedAgents, resentQuestions }
    for (const executionSnapshot of openExecutions) {
      const action = await this.reconcileSafely(executionSnapshot, now)
      if (action === Action.REQUEUED) watchdogSummary.recovered += 1
      else if (action) watchdogSummary.escalated += 1
    }
    return watchdogSummary
  }

  // Pergunta ao dono que o envio direto não entregou (ex.: WhatsApp caído) sai de novo pela outbox.
  private async resendQuestionsSafely(now: Date): Promise<number> {
    try {
      return (await this.unsentQuestionResend?.resend(now)) ?? 0
    } catch (error) {
      this.logger.error({ event: LogEventEnum.EXECUTION_WATCHDOG_FAILED, message: 'unsent question resend failed', error })
      return 0
    }
  }

  private async interruptStaleAgents(now: Date): Promise<number> {
    const interrupted = await this.executionHealthRepository.interruptStaleAgents(new Date(now.getTime() - this.limits.heartbeatStaleMs))
    if (interrupted) this.logger.warn({ event: LogEventEnum.AGENT_EXECUTIONS_INTERRUPTED, interrupted })
    return interrupted
  }

  // Uma execução com problema não impede a conferência das outras.
  private async reconcileSafely(executionSnapshot: ExecutionSnapshotType, now: Date): Promise<Action | undefined> {
    try {
      return await this.reconcile(executionSnapshot, now)
    } catch (error) {
      this.logger.error({ event: LogEventEnum.EXECUTION_WATCHDOG_FAILED, executionTaskId: executionSnapshot.executionTaskId, error })
      return undefined
    }
  }

  private async reconcile(executionSnapshot: ExecutionSnapshotType, now: Date): Promise<Action | undefined> {
    if (!executionSnapshot.executionTaskId) return undefined
    const jobState = await this.findTaskJobState.execute(executionSnapshot.executionTaskId)
    const executionHealth = classifyExecution(executionSnapshot, jobState, this.limits, now)
    switch (executionHealth.condition) {
      case Condition.ORPHAN:
        return this.recoverOrphan(executionSnapshot, executionHealth, now)
      case Condition.ANSWER_INCOMPLETE:
      case Condition.INCONSISTENT:
        return this.alert(executionSnapshot, executionHealth, Action.ESCALATED)
      case Condition.NO_PROGRESS:
        return this.alert(executionSnapshot, executionHealth, Action.NO_PROGRESS_ALERTED)
      default:
        return undefined
    }
  }

  private async recoverOrphan(executionSnapshot: ExecutionSnapshotType, executionHealth: ExecutionHealthType, now: Date): Promise<Action | undefined> {
    const tooOld = now.getTime() - (executionHealth.since ?? now).getTime() > this.environment.EXECUTION_WATCHDOG_MAX_AGE_HOURS * HOUR_MS
    const exhausted = executionSnapshot.recoveries >= this.environment.EXECUTION_WATCHDOG_MAX_RECOVERIES
    if (tooOld || exhausted || !this.environment.EXECUTION_WATCHDOG_RECOVERY_ENABLED) return this.alert(executionSnapshot, executionHealth, Action.ESCALATED)
    const attempt = executionSnapshot.recoveries + 1
    const executionTaskId = executionSnapshot.executionTaskId as string
    const recovered = await this.unitOfWork.run(async () => {
      if (!(await this.appendRecovery(executionSnapshot, Action.REQUEUED, attempt, ORPHAN_REASON))) return false
      await this.outbox.enqueue({
        target: 'task-queue',
        operation: TASK_RECOVER_OPERATION,
        idempotencyKey: `task-queue:${executionTaskId}:recover:${attempt}`,
        payload: { taskId: executionTaskId },
      })
      return true
    })
    if (!recovered) return undefined
    this.logger.warn({ event: LogEventEnum.EXECUTION_RECOVERED, executionTaskId, taskCode: executionSnapshot.code, attempt })
    return Action.REQUEUED
  }

  // Um aviso por execução e por motivo: o registro único na mesma transação impede repetir a cada varredura.
  private async alert(executionSnapshot: ExecutionSnapshotType, executionHealth: ExecutionHealthType, action: Action): Promise<Action | undefined> {
    const executionTaskId = executionSnapshot.executionTaskId as string
    const alerted = await this.unitOfWork.run(async () => {
      if (!(await this.appendRecovery(executionSnapshot, action, 1, executionHealth.condition))) return false
      await this.outbox.enqueue({
        target: 'owner',
        operation: 'message',
        idempotencyKey: `execution-health:${executionTaskId}:${action}`,
        payload: { text: buildEscalationText(executionSnapshot, executionHealth) },
      })
      return true
    })
    if (!alerted) return undefined
    this.logger.warn({ event: LogEventEnum.EXECUTION_ESCALATED, executionTaskId, taskCode: executionSnapshot.code, condition: executionHealth.condition })
    return action
  }

  private async appendRecovery(executionSnapshot: ExecutionSnapshotType, action: Action, attempt: number, reason: string): Promise<boolean> {
    return this.executionHealthRepository.appendRecovery({
      id: randomUUID(),
      executionTaskId: executionSnapshot.executionTaskId as string,
      projectTaskId: executionSnapshot.projectTaskId,
      action,
      attempt,
      reason,
      createdAt: new Date(),
    })
  }
}
