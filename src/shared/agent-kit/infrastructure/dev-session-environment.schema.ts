import Joi from 'joi'

export type DevSessionEnvironmentType = {
  AGENT_DEV_SESSION_MODEL?: string
  AGENT_DEV_SESSION_MAX_BUDGET_USD: number
}

export const DevSessionEnvironmentSchema = Joi.object<DevSessionEnvironmentType>({
  // Vazio: usa o ANTHROPIC_MODEL.
  AGENT_DEV_SESSION_MODEL: Joi.string().trim().empty(''),
  // Teto por rodada (uma mensagem do dono até a resposta final).
  AGENT_DEV_SESSION_MAX_BUDGET_USD: Joi.number().positive().empty('').default(20),
})
