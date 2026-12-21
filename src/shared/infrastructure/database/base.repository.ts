import { EntityTarget, FindManyOptions, FindOneOptions, FindOptionsOrder, FindOptionsWhere, In, ObjectLiteral, Repository } from 'typeorm'
import { ExceptionStatusEnum } from '../../domain/enums/exception-status.enum.js'
import { DomainException } from '../../domain/exceptions/domain.exception.js'
import { RepositoryPort } from '../../domain/ports/repository.port.js'
import { FindManyOptionsType } from '../../domain/types/find-many-options.type.js'
import { TransactionalManager } from './transactions/transactional-manager.js'
import { TypeormFindManyAdapter } from './typeorm-find-many.adapter.js'

export type ModelConvertibleType<Model> = ObjectLiteral & { id: string; toModel(): Model }

export type OrmEntityClassType<OrmEntity extends ObjectLiteral, Model> = EntityTarget<OrmEntity> & { fromModel(model: Model): OrmEntity }

export abstract class BaseRepository<OrmEntity extends ModelConvertibleType<Model>, Model, FilterShape = Record<string, unknown>> implements RepositoryPort<
  Model,
  FilterShape
> {
  protected abstract readonly resourceName: string
  protected abstract readonly resourceLabel: string
  private readonly findManyAdapter = new TypeormFindManyAdapter<OrmEntity>()

  constructor(
    private readonly transactionalManager: TransactionalManager,
    private readonly ormEntityClass: OrmEntityClassType<OrmEntity, Model>,
  ) {}

  protected get repository(): Repository<OrmEntity> {
    return this.transactionalManager.manager.getRepository(this.ormEntityClass)
  }

  async save(model: Model): Promise<Model> {
    const ormEntity = await this.repository.save(this.ormEntityClass.fromModel(model))
    return ormEntity.toModel()
  }

  async findMany(query: FindManyOptionsType<FilterShape>, options: FindManyOptions<OrmEntity> = {}): Promise<[Model[], number]> {
    const [ormEntities, count] = await this.repository.findAndCount({ ...options, ...this.buildFindOptions(query), ...this.buildPagination(query) })
    return [this.toModels(ormEntities), count]
  }

  async findAll(query: FindManyOptionsType<FilterShape>, options: FindManyOptions<OrmEntity> = {}): Promise<Model[]> {
    const ormEntities = await this.repository.find({ ...options, ...this.buildFindOptions(query) })
    return this.toModels(ormEntities)
  }

  async findOneById(id: string): Promise<Model> {
    return this.findOneByOrFail({ id } as FindOptionsWhere<OrmEntity>)
  }

  async assertEveryExistsByIds(ids: string[]): Promise<void> {
    const ormEntities = await this.repository.findBy({ id: In(ids) } as unknown as FindOptionsWhere<OrmEntity>)
    const foundIds = new Set(ormEntities.map((ormEntity) => ormEntity.id))
    const notFoundIds = ids.filter((id) => !foundIds.has(id))
    if (notFoundIds.length > 0) {
      throw this.notFound(`ids ${notFoundIds.join(', ')} not found`)
    }
  }

  protected async findOneOrFail(options: FindOneOptions<OrmEntity>): Promise<Model> {
    const ormEntity = await this.repository.findOne(options)
    if (!ormEntity) {
      throw this.notFound()
    }
    return ormEntity.toModel()
  }

  protected async findOneByOrFail(where: FindOptionsWhere<OrmEntity>): Promise<Model> {
    return this.findOneOrFail({ where })
  }

  protected notFound(detail?: string): DomainException {
    const resource = this.resourceName.toLowerCase()
    return new DomainException(`find-${resource}`, `${this.resourceLabel} não encontrado(a)`, detail ?? `${resource} not found`, ExceptionStatusEnum.NOT_FOUND)
  }

  private buildFindOptions(query: FindManyOptionsType<FilterShape>): FindManyOptions<OrmEntity> {
    return {
      where: this.buildWhere(query),
      relations: query.includes ? this.findManyAdapter.adaptIncludes(query.includes) : undefined,
      order: query.order as FindOptionsOrder<OrmEntity>,
    }
  }

  /** filter + businessRulesFilter valem sempre (AND); cada campo de search vira um OR que herda esses filtros. */
  private buildWhere(query: FindManyOptionsType<FilterShape>): FindOptionsWhere<OrmEntity> | FindOptionsWhere<OrmEntity>[] | undefined {
    const filters = [query.filter, query.businessRulesFilter].filter((filter) => filter !== undefined)
    const mergedFilter = filters.reduce<FindOptionsWhere<OrmEntity>>((where, filter) => ({ ...where, ...this.findManyAdapter.adaptFilter(filter) }), {})
    if (!query.search) {
      return filters.length > 0 ? mergedFilter : undefined
    }
    return this.findManyAdapter.adaptSearch(query.search).map((searchCondition) => ({ ...searchCondition, ...mergedFilter }))
  }

  private buildPagination(query: FindManyOptionsType<FilterShape>): Pick<FindManyOptions<OrmEntity>, 'skip' | 'take'> {
    if (query.unPaginated || !query.pageSize) {
      return {}
    }
    const page = query.page ?? 1
    return { skip: (page - 1) * query.pageSize, take: query.pageSize }
  }

  private toModels(ormEntities: OrmEntity[]): Model[] {
    return ormEntities.map((ormEntity) => ormEntity.toModel())
  }
}
