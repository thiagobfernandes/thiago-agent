import Joi from 'joi'

const MINUTE_MS = 60_000

export type ExecutionHealthEnvironmentType = {
  EXECUTION_WATCHDOG_ENABLED: boolean
  EXECUTION_WATCHDOG_RECOVERY_ENABLED: boolean
  EXECUTION_WATCHDOG_INTERVAL_MS: number
  EXECUTION_WATCHDOG_QUEUE_GRACE_MS: number
  EXECUTION_WATCHDOG_HEARTBEAT_STALE_MS: number
  EXECUTION_WATCHDOG_NO_PROGRESS_MS: number
  EXECUTION_WATCHDOG_NO_PROGRESS_MINUTES_BY_ROLE: string
  EXECUTION_WATCHDOG_MAX_RECOVERIES: number
  EXECUTION_WATCHDOG_MAX_AGE_HOURS: number
}

export const ExecutionHealthEnvironmentSchema = Joi.object<ExecutionHealthEnvironmentType>({
  EXECUTION_WATCHDOG_ENABLED: Joi.boolean().empty('').default(true),
  EXECUTION_WATCHDOG_RECOVERY_ENABLED: Joi.boolean().empty('').default(true),
  EXECUTION_WATCHDOG_INTERVAL_MS: Joi.number().integer().min(5_000).empty('').default(30_000),
  EXECUTION_WATCHDOG_QUEUE_GRACE_MS: Joi.number()
    .integer()
    .min(1_000)
    .empty('')
    .default(3 * MINUTE_MS),
  EXECUTION_WATCHDOG_HEARTBEAT_STALE_MS: Joi.number()
    .integer()
    .min(60_000)
    .empty('')
    .default(3 * MINUTE_MS),
  EXECUTION_WATCHDOG_NO_PROGRESS_MS: Joi.number()
    .integer()
    .min(60_000)
    .empty('')
    .default(20 * MINUTE_MS),
  // Ex: "developer=30,reviewer=15".
  EXECUTION_WATCHDOG_NO_PROGRESS_MINUTES_BY_ROLE: Joi.string()
    .pattern(/^[a-z_]+=\d+(?:,[a-z_]+=\d+)*$/)
    .empty('')
    .default('developer=30'),
  EXECUTION_WATCHDOG_MAX_RECOVERIES: Joi.number().integer().min(0).max(10).empty('').default(3),
  EXECUTION_WATCHDOG_MAX_AGE_HOURS: Joi.number().integer().min(1).empty('').default(24),
})

export function buildExecutionHealthLimits(environment: ExecutionHealthEnvironmentType) {
  return {
    queueGraceMs: environment.EXECUTION_WATCHDOG_QUEUE_GRACE_MS,
    heartbeatStaleMs: environment.EXECUTION_WATCHDOG_HEARTBEAT_STALE_MS,
    noProgressMs: environment.EXECUTION_WATCHDOG_NO_PROGRESS_MS,
    noProgressByRole: Object.fromEntries(
      environment.EXECUTION_WATCHDOG_NO_PROGRESS_MINUTES_BY_ROLE.split(',').map((entry) => {
        const [agentRole, minutes] = entry.split('=')
        return [agentRole, Number(minutes) * MINUTE_MS]
      }),
    ),
  }
}
