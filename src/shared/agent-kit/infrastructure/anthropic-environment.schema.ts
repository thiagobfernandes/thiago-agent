import Joi from 'joi'

export type AnthropicEnvironmentType = {
  AGENT_WORK_PROJECTS: string
  AGENT_STANDARD_MODEL?: string
  AGENT_SUPPORT_MODEL?: string
  AGENT_ECONOMY_MODEL: string
  AGENT_CODEX_ECONOMY_MODEL?: string
  ANTHROPIC_MODEL: string
  AGENT_WORKSPACE_PATH?: string
  AGENT_FULL_ACCESS: boolean
  AGENT_ADDITIONAL_DIRECTORIES: string
  AGENT_PERSONAL_CLAUDE_CONFIG_DIR?: string
  AGENT_WORK_CLAUDE_CONFIG_DIR?: string
  AGENT_WORK_CODEX_HOME?: string
  AGENT_CODEX_MODEL?: string
  AGENT_SKILLS_PATH: string
  AGENT_MAX_BUDGET_USD?: number
}

export const AnthropicEnvironmentSchema = Joi.object<AnthropicEnvironmentType>({
  AGENT_WORK_PROJECTS: Joi.string().allow('').default(''),
  AGENT_STANDARD_MODEL: Joi.string().trim().empty(''),
  AGENT_SUPPORT_MODEL: Joi.string().trim().empty('').default('sonnet'),
  AGENT_ECONOMY_MODEL: Joi.string().trim().empty('').default('haiku'),
  AGENT_CODEX_ECONOMY_MODEL: Joi.string().trim().empty(''),
  ANTHROPIC_MODEL: Joi.string().default('claude-opus-5-5'),
  AGENT_WORKSPACE_PATH: Joi.string(),
  AGENT_FULL_ACCESS: Joi.boolean().default(false),
  AGENT_ADDITIONAL_DIRECTORIES: Joi.string().default('/'),
  AGENT_PERSONAL_CLAUDE_CONFIG_DIR: Joi.string().allow(''),
  AGENT_WORK_CLAUDE_CONFIG_DIR: Joi.string().allow(''),
  AGENT_WORK_CODEX_HOME: Joi.string().empty(''),
  AGENT_CODEX_MODEL: Joi.string().empty(''),
  AGENT_SKILLS_PATH: Joi.string().default('capabilities'),
  // Teto por execução de agente no Claude. O p95 do Developer fica abaixo de US$ 3.
  AGENT_MAX_BUDGET_USD: Joi.number().positive().empty('').default(5),
})
