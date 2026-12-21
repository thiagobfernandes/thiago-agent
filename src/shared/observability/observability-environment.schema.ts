import Joi from 'joi'
import { LogColorModeEnum } from './logger/log-color-mode.enum.js'
import { LogLevelEnum } from './logger/log-level.enum.js'

export type ObservabilityEnvironmentType = {
  LOG_LEVEL: LogLevelEnum
  LOG_COLORS: LogColorModeEnum
}

export const ObservabilityEnvironmentSchema = Joi.object<ObservabilityEnvironmentType>({
  LOG_LEVEL: Joi.string()
    .valid(...Object.values(LogLevelEnum))
    .default(LogLevelEnum.INFO),
  LOG_COLORS: Joi.string()
    .valid(...Object.values(LogColorModeEnum))
    .default(LogColorModeEnum.AUTO),
})
