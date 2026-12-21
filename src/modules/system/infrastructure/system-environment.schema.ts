import Joi from 'joi'

export type SystemEnvironmentType = {
  APP_RESTART_SCRIPT_PATH: string
  APP_RESTART_TIMEOUT_MS: number
}

export const SystemEnvironmentSchema = Joi.object<SystemEnvironmentType>({
  APP_RESTART_SCRIPT_PATH: Joi.string().empty('').default('scripts/restart.sh'),
  APP_RESTART_TIMEOUT_MS: Joi.number().integer().positive().empty('').default(300000),
})
