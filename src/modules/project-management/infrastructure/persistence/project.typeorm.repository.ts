import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js'
import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../../shared/infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectRepositoryPort } from '../../domain/ports/project.repository.port.js'
import { ProjectFilterType } from '../../domain/types/project-filter.type.js'
import { ProjectStatusEnum } from '../../domain/enums/project-status.enum.js'
import { ProjectOrmEntity } from './project.orm-entity.js'

@Injectable()
export class ProjectTypeormRepository extends BaseRepository<ProjectOrmEntity, ProjectEntity, ProjectFilterType> implements ProjectRepositoryPort {
  protected readonly resourceName = 'Project'
  protected readonly resourceLabel = 'Projeto'
  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, ProjectOrmEntity)
  }

  async registerIfAbsent(project: ProjectEntity) {
    await this.repository
      .createQueryBuilder()
      .insert()
      .values(ProjectOrmEntity.fromModel(project) as QueryDeepPartialEntity<ProjectOrmEntity>)
      .orIgnore()
      .execute()
    const saved = await this.findOneBySlug(project.slug)
    if (!saved || saved.taskPrefix !== project.taskPrefix) throw new Error('Conflito no cadastro do projeto')
    return saved
  }

  async lockProject(id: string) {
    await this.repository.createQueryBuilder('project').where('project.id = :id', { id }).setLock('pessimistic_write').getOneOrFail()
  }

  async findOneBySlug(slug: string): Promise<ProjectEntity | undefined> {
    return (await this.repository.findOneBy({ slug }))?.toModel()
  }

  async findAllActive(): Promise<ProjectEntity[]> {
    const projects = await this.repository.findBy({ status: ProjectStatusEnum.ACTIVE })
    return projects.map((project) => project.toModel())
  }

  async reserveTaskNumbers(projectId: string, count: number): Promise<number[]> {
    if (!Number.isInteger(count) || count < 1) throw new RangeError('count must be a positive integer')
    const rows = (await this.repository.query(
      `INSERT INTO project_task_counters (project_id, next_number) VALUES ($1, $2)
       ON CONFLICT (project_id) DO UPDATE SET next_number = project_task_counters.next_number + EXCLUDED.next_number
       RETURNING next_number`,
      [projectId, count],
    )) as Array<{ next_number: number | string }>
    const lastNumber = Number(rows[0]?.next_number)
    return Array.from({ length: count }, (_, index) => lastNumber - count + index + 1)
  }
}
