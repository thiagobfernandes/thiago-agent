import Joi from 'joi'
import { ModelPolicyEnum } from '../domain/model-decision.type.js'
import { DEFAULT_CLAUDE_CODE_PROMPT_ROLES } from './claude-code-prompt.js'

export type AnthropicEnvironmentType = {
  AGENT_WORK_PROJECTS: string
  AGENT_NATIVE_PROJECTS: string
  AGENT_CLAUDE_CODE_PROMPT_ROLES: string
  AGENT_STANDARD_MODEL?: string
  AGENT_SUPPORT_MODEL?: string
  AGENT_MODEL_POLICY: ModelPolicyEnum
  AGENT_DEVELOPER_MODEL_BY_COMPLEXITY: boolean
  AGENT_ECONOMY_MODEL: string
  AGENT_CODEX_ECONOMY_MODEL?: string
  ANTHROPIC_MODEL: string
  AGENT_WORKSPACE_PATH?: string
  AGENT_FULL_ACCESS: boolean
  AGENT_ROOT_ACCESS: boolean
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
  // Projetos cujo .claude/ (CLAUDE.md, rules, skills, hooks) é carregado para Supervisor, Developer, Reviewer e Documentation.
  AGENT_NATIVE_PROJECTS: Joi.string().allow('').default(''),
  // Papéis que partem do prompt base do Claude Code, com as regras do NOUS no fim. Vazio = todos só com o prompt próprio.
  AGENT_CLAUDE_CODE_PROMPT_ROLES: Joi.string().allow('').default(DEFAULT_CLAUDE_CODE_PROMPT_ROLES),
  AGENT_STANDARD_MODEL: Joi.string().trim().empty(''),
  AGENT_SUPPORT_MODEL: Joi.string().trim().empty('').default('sonnet'),
  // complexity: plano e revisão simples ou médios no AGENT_SUPPORT_MODEL; principal: todo papel técnico no ANTHROPIC_MODEL.
  AGENT_MODEL_POLICY: Joi.string()
    .valid(...Object.values(ModelPolicyEnum))
    .empty('')
    .default(ModelPolicyEnum.COMPLEXITY),
  // Experimento separado: Developer e Documentation no AGENT_STANDARD_MODEL em tarefa simples ou média sem risco elevado.
  AGENT_DEVELOPER_MODEL_BY_COMPLEXITY: Joi.boolean().empty('').default(false),
  AGENT_ECONOMY_MODEL: Joi.string().trim().empty('').default('haiku'),
  AGENT_CODEX_ECONOMY_MODEL: Joi.string().trim().empty(''),
  ANTHROPIC_MODEL: Joi.string().default('claude-opus-5-5'),
  AGENT_WORKSPACE_PATH: Joi.string(),
  AGENT_FULL_ACCESS: Joi.boolean().default(false),
  AGENT_ROOT_ACCESS: Joi.boolean().empty('').default(false),
  AGENT_ADDITIONAL_DIRECTORIES: Joi.string().default('/'),
  AGENT_PERSONAL_CLAUDE_CONFIG_DIR: Joi.string().allow(''),
  AGENT_WORK_CLAUDE_CONFIG_DIR: Joi.string().allow(''),
  AGENT_WORK_CODEX_HOME: Joi.string().empty(''),
  AGENT_CODEX_MODEL: Joi.string().empty(''),
  AGENT_SKILLS_PATH: Joi.string().default('capabilities'),
  // Teto por execução de agente no Claude. O p95 do Developer fica abaixo de US$ 3.
  AGENT_MAX_BUDGET_USD: Joi.number().positive().empty('').default(5),
})
