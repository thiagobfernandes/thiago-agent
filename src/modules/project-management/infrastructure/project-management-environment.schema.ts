import Joi from 'joi'

export type ProjectManagementEnvironmentType = {
  PROJECT_ASSISTANT_SLUG: string
  PROJECT_MANAGEMENT_ENABLED: boolean
  AGENT_PROJECT_MANAGER_ENABLED: boolean
  PROJECT_EXECUTION_TIMEOUT_MS: number
  PROJECT_TASK_MAX_TOKENS: number
  PROJECT_TASK_BUDGET_USD: number
  PROJECT_MONTHLY_BUDGET_USD: number
  PROJECT_DAILY_ENABLED: boolean
  PROJECT_WEEKLY_REPORT_ENABLED: boolean
  PROJECT_BLOCKER_ALERTS_ENABLED: boolean
  PROJECT_REPORT_TIMEZONE: string
  PROJECT_DAILY_CRON: string
  PROJECT_WEEKLY_CRON: string
  PROJECT_REPORT_CHANNELS: string
  TRELLO_BACKLOG_ALERTS_ENABLED: boolean
  TBFERNANDES_SYNC_ENABLED: boolean
}

export const PROJECT_REPORT_CHANNEL_VALUES = ['whatsapp', 'slack', 'both'] as const

export const ProjectManagementEnvironmentSchema = Joi.object<ProjectManagementEnvironmentType>({
  PROJECT_ASSISTANT_SLUG: Joi.string().trim().lowercase().allow('').default(''),
  PROJECT_MANAGEMENT_ENABLED: Joi.boolean().default(true),
  AGENT_PROJECT_MANAGER_ENABLED: Joi.boolean().default(true),
  PROJECT_EXECUTION_TIMEOUT_MS: Joi.number().integer().min(0).default(0),
  PROJECT_TASK_MAX_TOKENS: Joi.number().integer().min(0).default(0),
  PROJECT_TASK_BUDGET_USD: Joi.number().min(0).default(0),
  PROJECT_MONTHLY_BUDGET_USD: Joi.number().min(0).default(0),
  PROJECT_DAILY_ENABLED: Joi.boolean().default(false),
  PROJECT_WEEKLY_REPORT_ENABLED: Joi.boolean().default(false),
  PROJECT_BLOCKER_ALERTS_ENABLED: Joi.boolean().default(false),
  PROJECT_REPORT_TIMEZONE: Joi.string().trim().default('America/Sao_Paulo'),
  PROJECT_DAILY_CRON: Joi.string().trim().default('0 9 * * 1-5'),
  PROJECT_WEEKLY_CRON: Joi.string().trim().default('0 9 * * 1'),
  PROJECT_REPORT_CHANNELS: Joi.string()
    .valid(...PROJECT_REPORT_CHANNEL_VALUES)
    .default('whatsapp'),
  TRELLO_BACKLOG_ALERTS_ENABLED: Joi.boolean().default(false),
  TBFERNANDES_SYNC_ENABLED: Joi.boolean().default(false),
})
