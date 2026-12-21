import Joi from 'joi'

type ListQuerySchemaOptionsType = {
  filter?: Joi.PartialSchemaMap
  search?: Joi.PartialSchemaMap
  includes?: readonly string[]
  orderBy?: readonly string[]
}

export class PagedRequestSchema {
  static readonly page = Joi.number().integer().min(1).default(1)
  static readonly pageSize = Joi.number().integer().min(1).max(100).default(20)
  static readonly unPaginated = Joi.boolean().default(false)
  static readonly sortDirection = Joi.string().valid('ASC', 'DESC')

  static buildListQuery(listQuerySchemaOptions: ListQuerySchemaOptionsType = {}): Joi.ObjectSchema {
    return Joi.object({
      page: PagedRequestSchema.page,
      pageSize: PagedRequestSchema.pageSize,
      unPaginated: PagedRequestSchema.unPaginated,
      filter: Joi.object(listQuerySchemaOptions.filter ?? {}),
      search: Joi.object(listQuerySchemaOptions.search ?? {}),
      includes: Joi.array().items(Joi.string().valid(...(listQuerySchemaOptions.includes ?? []))),
      order: Joi.object(PagedRequestSchema.buildOrderFields(listQuerySchemaOptions.orderBy ?? [])),
    })
  }

  private static buildOrderFields(orderBy: readonly string[]): Joi.PartialSchemaMap {
    return Object.fromEntries(orderBy.map((field) => [field, PagedRequestSchema.sortDirection]))
  }
}
