import Joi from 'joi'

export type OutboxEnvironmentType = {
  OUTBOX_WORKER_ENABLED: boolean
  OUTBOX_SWEEP_INTERVAL_MS: number
  OUTBOX_MAX_ATTEMPTS: number
}

export const OutboxEnvironmentSchema = Joi.object<OutboxEnvironmentType>({
  OUTBOX_WORKER_ENABLED: Joi.boolean().default(true),
  OUTBOX_SWEEP_INTERVAL_MS: Joi.number().integer().min(1_000).default(30_000),
  OUTBOX_MAX_ATTEMPTS: Joi.number().integer().min(1).max(20).default(8),
})
