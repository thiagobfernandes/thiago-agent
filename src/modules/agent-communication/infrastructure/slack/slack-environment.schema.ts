/* oxlint-disable unicorn/no-thenable -- Joi.when usa a propriedade then */
import Joi from 'joi'

export type SlackEnvironmentType = {
  SLACK_ENABLED: boolean
  SLACK_BOT_TOKEN: string
  SLACK_APP_TOKEN: string
  SLACK_SIGNING_SECRET: string
  SLACK_WORKSPACE_ID: string
  SLACK_OWNER_USER_ID: string
  SLACK_REPLY_CHANNEL: 'slack' | 'whatsapp' | 'both'
  SLACK_AUTHORIZED_USER_IDS: string
  SLACK_SOCKET_MODE_ENABLED: boolean
  SLACK_ORGANIZATIONAL_CHANNELS: string
  SLACK_PROFESSIONAL_CHANNELS_PRIVATE: boolean
  SLACK_DAILY_CHANNEL: string
  SLACK_ALERTS_CHANNEL: string
  SLACK_TIMEOUT_MS: number
  SLACK_MAX_RETRIES: number
}

// Credenciais só são exigidas com a integração ligada, e o app token só no Socket Mode.
export const SlackEnvironmentSchema = Joi.object<SlackEnvironmentType>({
  SLACK_ENABLED: Joi.boolean().default(false),
  SLACK_BOT_TOKEN: Joi.string()
    .trim()
    .empty('')
    .when('SLACK_ENABLED', {
      is: true,
      then: Joi.string()
        .pattern(/^xoxb-/)
        .required(),
      otherwise: Joi.any().default(''),
    }),
  SLACK_SOCKET_MODE_ENABLED: Joi.boolean().default(true),
  SLACK_APP_TOKEN: Joi.string()
    .trim()
    .empty('')
    .when('SLACK_ENABLED', {
      is: true,
      then: Joi.when('SLACK_SOCKET_MODE_ENABLED', {
        is: true,
        then: Joi.string()
          .pattern(/^xapp-/)
          .required(),
        otherwise: Joi.any().default(''),
      }),
      otherwise: Joi.any().default(''),
    }),
  SLACK_SIGNING_SECRET: Joi.string().trim().allow('').default(''),
  SLACK_WORKSPACE_ID: Joi.string()
    .trim()
    .empty('')
    .when('SLACK_ENABLED', { is: true, then: Joi.required(), otherwise: Joi.any().default('') }),
  SLACK_REPLY_CHANNEL: Joi.string().valid('slack', 'whatsapp', 'both').default('slack'),
  SLACK_OWNER_USER_ID: Joi.string().trim().allow('').default(''),
  SLACK_AUTHORIZED_USER_IDS: Joi.string().trim().allow('').default(''),
  SLACK_ORGANIZATIONAL_CHANNELS: Joi.string()
    .trim()
    .default('general,announcements,project-management,daily,development,code-review,documentation,infrastructure,research,alerts,releases'),
  SLACK_PROFESSIONAL_CHANNELS_PRIVATE: Joi.boolean().default(true),
  SLACK_DAILY_CHANNEL: Joi.string().trim().default('daily'),
  SLACK_ALERTS_CHANNEL: Joi.string().trim().default('alerts'),
  SLACK_TIMEOUT_MS: Joi.number().integer().min(1_000).default(10_000),
  SLACK_MAX_RETRIES: Joi.number().integer().min(0).max(5).default(3),
})

export function extractAuthorizedSlackUserIds(slackEnvironment: SlackEnvironmentType): string[] {
  return [slackEnvironment.SLACK_OWNER_USER_ID, ...slackEnvironment.SLACK_AUTHORIZED_USER_IDS.split(',')].map((userId) => userId.trim()).filter(Boolean)
}
