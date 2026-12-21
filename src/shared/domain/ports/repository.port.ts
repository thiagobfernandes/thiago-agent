import { FindManyOptionsType } from '../types/find-many-options.type.js'

export abstract class RepositoryPort<Model, FilterShape = Record<string, unknown>> {
  abstract save(model: Model): Promise<Model>
  abstract findMany(query: FindManyOptionsType<FilterShape>): Promise<[Model[], number]>
  abstract findOneById(id: string): Promise<Model>
}
