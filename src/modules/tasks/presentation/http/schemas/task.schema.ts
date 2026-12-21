import Joi from 'joi'
import { PagedRequestSchema } from '../../../../../shared/presentation/http/schemas/paged-request.schema.js'
import { TaskOriginEnum } from '../../../domain/enums/task-origin.enum.js'
import { TaskStatusEnum } from '../../../domain/enums/task-status.enum.js'

export type CreateTaskBodyType = { request: string; requesterId?: string }

export class TaskSchema {
  static readonly taskId = Joi.string().uuid().required()
  static readonly createTaskBody = Joi.object<CreateTaskBodyType>({
    request: Joi.string().trim().min(3).max(10000).required(),
    requesterId: Joi.string().trim().max(255),
  })
  static readonly listQuery = PagedRequestSchema.buildListQuery({
    filter: {
      status: Joi.alternatives(Joi.string().valid(...Object.values(TaskStatusEnum)), Joi.array().items(Joi.string().valid(...Object.values(TaskStatusEnum)))),
      origin: Joi.string().valid(...Object.values(TaskOriginEnum)),
      requesterId: Joi.string().trim(),
    },
    search: { request: Joi.string().trim() },
    orderBy: ['createdAt', 'finishedAt'],
  })
}
