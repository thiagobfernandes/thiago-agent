export type EntityFilterType<Shape> = { [Key in keyof Shape]?: unknown }

export type DateRangeFilterType = { from?: Date; to?: Date }

export type SortDirectionType = 'ASC' | 'DESC'

export type PagedRequestType<Shape> = {
  page: number
  pageSize: number
  filter?: EntityFilterType<Shape>
  search?: EntityFilterType<Shape>
  businessRulesFilter?: EntityFilterType<Shape>
  order?: { [Key in keyof Shape]?: SortDirectionType }
  includes?: string[]
  unPaginated?: boolean
}

export type FindManyOptionsType<Shape> = Partial<PagedRequestType<Shape>>
