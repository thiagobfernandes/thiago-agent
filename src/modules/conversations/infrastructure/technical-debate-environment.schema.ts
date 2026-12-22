import Joi from 'joi'

export type TechnicalDebateEnvironmentType = {
  AGENT_DEBATE_ENABLED: boolean
  AGENT_DEBATE_MAX_COST_USD: number
  AGENT_DEBATE_TIMEOUT_MS: number
}

export const TechnicalDebateEnvironmentSchema = Joi.object<TechnicalDebateEnvironmentType>({
  AGENT_DEBATE_ENABLED: Joi.boolean().default(false),
  AGENT_DEBATE_MAX_COST_USD: Joi.number().positive().default(1),
  AGENT_DEBATE_TIMEOUT_MS: Joi.number().integer().positive().default(240_000),
})
