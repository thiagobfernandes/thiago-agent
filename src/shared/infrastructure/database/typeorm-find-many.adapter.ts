import { And, FindOperator, FindOptionsRelations, FindOptionsWhere, ILike, In, IsNull, LessThanOrEqual, MoreThanOrEqual, ObjectLiteral } from 'typeorm'
import { DateRangeFilterType } from '../../domain/types/find-many-options.type.js'

type FilterValuesType = Record<string, unknown>

export class TypeormFindManyAdapter<OrmEntity extends ObjectLiteral> {
  /** Igualdade; array → IN; null → IS NULL; { from, to } → intervalo; objeto → relação aninhada. */
  adaptFilter(filter: FilterValuesType): FindOptionsWhere<OrmEntity> {
    const entries = Object.entries(filter).filter(([, value]) => value !== undefined)
    return Object.fromEntries(entries.map(([key, value]) => [key, this.adaptFilterValue(value)])) as FindOptionsWhere<OrmEntity>
  }

  adaptSearch(search: FilterValuesType): FindOptionsWhere<OrmEntity>[] {
    return Object.entries(this.extractSearchPaths(search)).map(
      ([path, value]) => this.buildNestedCondition(path.split('.'), value) as FindOptionsWhere<OrmEntity>,
    )
  }

  /** ['events', 'task.owner'] → { events: true, task: { owner: true } } (formato exigido pelo TypeORM 1.x). */
  adaptIncludes(includes: string[]): FindOptionsRelations<OrmEntity> {
    return includes.reduce<Record<string, unknown>>(
      (relations, include) => this.mergeRelationPath(relations, include.split('.')),
      {},
    ) as FindOptionsRelations<OrmEntity>
  }

  adaptDateFilter(dateRangeFilter: DateRangeFilterType): FindOperator<Date> {
    if (dateRangeFilter.from && dateRangeFilter.to) {
      return And(MoreThanOrEqual(dateRangeFilter.from), LessThanOrEqual(dateRangeFilter.to))
    }
    if (dateRangeFilter.from) {
      return MoreThanOrEqual(dateRangeFilter.from)
    }
    return LessThanOrEqual(dateRangeFilter.to as Date)
  }

  private adaptFilterValue(value: unknown): unknown {
    if (value === null) {
      return IsNull()
    }
    if (Array.isArray(value)) {
      return this.isObject(value[0]) ? value.map((item) => this.adaptFilter(item as FilterValuesType)) : In(value)
    }
    if (value instanceof FindOperator) {
      return value
    }
    if (this.isDateRangeFilter(value)) {
      return this.adaptDateFilter(value)
    }
    if (this.isObject(value)) {
      return this.adaptFilter(value as FilterValuesType)
    }
    return value
  }

  private extractSearchPaths(search: FilterValuesType, parentPath?: string): Record<string, FindOperator<string>> {
    return Object.entries(search).reduce<Record<string, FindOperator<string>>>((searchPaths, [key, value]) => {
      const path = parentPath ? `${parentPath}.${key}` : key
      if (this.isObject(value)) {
        return { ...searchPaths, ...this.extractSearchPaths(value as FilterValuesType, path) }
      }
      return { ...searchPaths, [path]: ILike(`%${String(value)}%`) }
    }, {})
  }

  private mergeRelationPath(relations: Record<string, unknown>, [relation, ...nestedRelations]: string[]): Record<string, unknown> {
    if (nestedRelations.length === 0) {
      return { ...relations, [relation]: relations[relation] ?? true }
    }
    const currentRelation = this.isObject(relations[relation]) ? (relations[relation] as Record<string, unknown>) : {}
    return { ...relations, [relation]: this.mergeRelationPath(currentRelation, nestedRelations) }
  }

  private buildNestedCondition([key, ...remainingKeys]: string[], value: unknown): FilterValuesType {
    return { [key]: remainingKeys.length > 0 ? this.buildNestedCondition(remainingKeys, value) : value }
  }

  private isDateRangeFilter(value: unknown): value is DateRangeFilterType {
    return this.isObject(value) && ('from' in value || 'to' in value)
  }

  private isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !(value instanceof Date)
  }
}
