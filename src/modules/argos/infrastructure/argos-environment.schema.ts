import Joi from 'joi'
import { ArgosModeEnum } from '../domain/enums/argos-mode.enum.js'
import { ArgosProviderEnum } from '../domain/enums/argos-provider.enum.js'

export type ArgosEnvironmentType = {
  ARGOS_MODE: ArgosModeEnum
  ARGOS_PROVIDER: ArgosProviderEnum
  ARGOS_MODEL: string
  ARGOS_ADVISOR_ENABLED: boolean
  ARGOS_MAX_FOLLOW_UPS: number
  ARGOS_MAX_REVIEWS_PER_DEMAND: number
  ARGOS_MAX_REVIEWS_PER_DAY: number
  ARGOS_MAX_INPUT_CHARS: number
  ARGOS_MAX_COST_PER_DEMAND_USD: number
  ARGOS_MAX_COST_PER_DAY_USD: number
  ARGOS_TIMEOUT_MS: number
  ARGOS_CIRCUIT_FAILURES: number
  ARGOS_CIRCUIT_COOLDOWN_MS: number
}

export const ArgosEnvironmentSchema = Joi.object<ArgosEnvironmentType>({
  ARGOS_MODE: Joi.string()
    .valid(...Object.values(ArgosModeEnum))
    .empty('')
    .default(ArgosModeEnum.OFF),
  ARGOS_PROVIDER: Joi.string()
    .valid(...Object.values(ArgosProviderEnum))
    .empty('')
    .default(ArgosProviderEnum.DETERMINISTIC),
  ARGOS_MODEL: Joi.string().allow('').default(''),
  // Responde a dúvida técnica dos agentes no lugar do dono, lendo o projeto. Independe do ARGOS_MODE.
  ARGOS_ADVISOR_ENABLED: Joi.boolean().empty('').default(false),
  ARGOS_MAX_FOLLOW_UPS: Joi.number().integer().min(0).max(2).empty('').default(2),
  ARGOS_MAX_REVIEWS_PER_DEMAND: Joi.number().integer().min(1).empty('').default(6),
  ARGOS_MAX_REVIEWS_PER_DAY: Joi.number().integer().min(1).empty('').default(50),
  // Cerca de 4 caracteres por token: 12000 dá uns 3 mil tokens de conteúdo.
  ARGOS_MAX_INPUT_CHARS: Joi.number().integer().min(1000).empty('').default(12000),
  ARGOS_MAX_COST_PER_DEMAND_USD: Joi.number().min(0).empty('').default(0.25),
  ARGOS_MAX_COST_PER_DAY_USD: Joi.number().min(0).empty('').default(1),
  ARGOS_TIMEOUT_MS: Joi.number().integer().min(1000).empty('').default(60000),
  ARGOS_CIRCUIT_FAILURES: Joi.number().integer().min(1).empty('').default(3),
  ARGOS_CIRCUIT_COOLDOWN_MS: Joi.number().integer().min(1000).empty('').default(600000),
})
