/* oxlint-disable unicorn/no-thenable -- Joi.when usa a propriedade then */
import Joi from 'joi'

export type TrelloEnvironmentType = {
  TRELLO_ENABLED: boolean
  TRELLO_BASE_URL: string
  TRELLO_KEY: string
  TRELLO_TOKEN: string
  TRELLO_WORKSPACE_ID: string
  TRELLO_APP_SECRET: string
  TRELLO_WEBHOOK_CALLBACK_URL: string
  TRELLO_TIMEOUT_MS: number
  TRELLO_MAX_RETRIES: number
}

// Chave e token só são exigidos com a integração ligada.
export const TrelloEnvironmentSchema = Joi.object<TrelloEnvironmentType>({
  TRELLO_ENABLED: Joi.boolean().default(false),
  TRELLO_BASE_URL: Joi.string().uri().default('https://api.trello.com/1'),
  TRELLO_KEY: Joi.string()
    .trim()
    .empty('')
    .when('TRELLO_ENABLED', { is: true, then: Joi.required(), otherwise: Joi.any().default('') }),
  TRELLO_TOKEN: Joi.string()
    .trim()
    .empty('')
    .when('TRELLO_ENABLED', { is: true, then: Joi.required(), otherwise: Joi.any().default('') }),
  TRELLO_WORKSPACE_ID: Joi.string().trim().allow('').default(''),
  TRELLO_APP_SECRET: Joi.string().trim().allow('').default(''),
  TRELLO_WEBHOOK_CALLBACK_URL: Joi.string()
    .trim()
    .uri({ scheme: ['https'] })
    .allow('')
    .default(''),
  TRELLO_TIMEOUT_MS: Joi.number().integer().min(1_000).default(10_000),
  TRELLO_MAX_RETRIES: Joi.number().integer().min(0).max(6).default(3),
})
