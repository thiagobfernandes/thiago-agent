import Joi from 'joi'
import { StudioCommandEnum } from '../../../domain/enums/studio-command.enum.js'

const MAX_LIMIT = 500

export type StudioTasksQueryType = { project?: string; status?: string; limit: number }
export type StudioRunsQueryType = { agent?: string; status?: string; limit: number }
export type StudioConversationQueryType = { after?: Date; limit: number }
export type StudioCommandBodyType = { command: StudioCommandEnum; code?: string; text?: string }

export class StudioSchema {
  static readonly taskCode = Joi.string()
    .uppercase()
    .pattern(/^[A-Z][A-Z0-9]{1,5}-\d{3,}$/)
    .required()
  static readonly limit = Joi.number().integer().min(1).max(MAX_LIMIT)
  static readonly tasksQuery = Joi.object<StudioTasksQueryType>({
    project: Joi.string().trim().max(64),
    status: Joi.string().trim().max(200),
    limit: StudioSchema.limit.default(200),
  })
  static readonly runsQuery = Joi.object<StudioRunsQueryType>({
    agent: Joi.string().trim().max(64),
    status: Joi.string().valid('RUNNING', 'COMPLETED', 'FAILED'),
    limit: StudioSchema.limit.default(100),
  })
  static readonly conversationQuery = Joi.object<StudioConversationQueryType>({
    after: Joi.date().iso(),
    limit: StudioSchema.limit.default(100),
  })
  static readonly commandBody = Joi.object<StudioCommandBodyType>({
    command: Joi.string()
      .valid(...Object.values(StudioCommandEnum))
      .required(),
    code: Joi.string().trim().max(20),
    text: Joi.string().trim().max(4000),
  })
}
