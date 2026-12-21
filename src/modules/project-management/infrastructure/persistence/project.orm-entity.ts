import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectStatusEnum } from '../../domain/enums/project-status.enum.js'
import type { ProjectPropsType } from '../../domain/entities/project.entity.js'

@Entity('project_task_counters')
export class ProjectCounterOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'project_id' }) projectId: string
  @Column({ type: 'integer', name: 'next_number', default: 0 }) nextNumber: number
}

@Entity('projects')
@Index('idx_projects_slug', ['slug'], { unique: true })
@Index('idx_projects_status', ['status'])
export class ProjectOrmEntity {
  @PrimaryColumn({ type: 'uuid' })
  id: string

  @Column({ type: 'text' })
  name: string

  @Column({ type: 'text' })
  slug: string

  @Column({ type: 'varchar', length: 6, name: 'task_prefix', unique: true })
  taskPrefix: string

  @Column({ type: 'text', nullable: true })
  description: string | null

  @Column({ type: 'jsonb', default: '[]' })
  objectives: string[]

  @Column({ type: 'enum', enum: ProjectStatusEnum, enumName: 'project_status_enum', default: ProjectStatusEnum.ACTIVE })
  status: ProjectStatusEnum

  @Column({ type: 'enum', enum: ProjectCategoryEnum, enumName: 'project_category_enum' })
  category: ProjectCategoryEnum

  @Column({ type: 'enum', enum: ProjectPriorityEnum, enumName: 'project_priority_enum', default: ProjectPriorityEnum.MEDIUM })
  priority: ProjectPriorityEnum

  @Column({ type: 'text', name: 'repository_url', nullable: true })
  repositoryUrl: string | null

  @Column({ type: 'text', name: 'workspace_path', nullable: true })
  workspacePath: string | null

  @Column({ type: 'text', name: 'knowledge_context', nullable: true })
  knowledgeContext: string | null

  @Column({ type: 'enum', enum: AgentAccountEnum, enumName: 'agent_account_enum' })
  account: AgentAccountEnum

  @Column({ type: 'jsonb', name: 'available_agents', default: '[]' })
  availableAgents: AgentRoleEnum[]

  @Column({ type: 'jsonb', default: '{}' })
  integrations: ProjectPropsType['integrations']

  @Column({ type: 'jsonb', default: '{}' })
  settings: Record<string, unknown>

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date

  static fromModel(projectEntity: ProjectEntity): ProjectOrmEntity {
    const props = projectEntity.toProps()
    const entity = new ProjectOrmEntity()
    Object.assign(entity, {
      id: props.id,
      name: props.name,
      slug: props.slug,
      taskPrefix: props.taskPrefix,
      description: props.description ?? null,
      objectives: props.objectives,
      status: props.status,
      category: props.category,
      priority: props.priority,
      repositoryUrl: props.repositoryUrl ?? null,
      workspacePath: props.workspacePath ?? null,
      knowledgeContext: props.knowledgeContext ?? null,
      account: props.account,
      availableAgents: props.availableAgents,
      integrations: props.integrations,
      settings: props.settings,
      createdAt: props.createdAt,
      updatedAt: props.updatedAt,
    })
    return entity
  }

  toModel(): ProjectEntity {
    return ProjectEntity.restore({
      id: this.id,
      name: this.name,
      slug: this.slug,
      taskPrefix: this.taskPrefix,
      description: this.description ?? undefined,
      objectives: this.objectives,
      status: this.status,
      category: this.category,
      priority: this.priority,
      repositoryUrl: this.repositoryUrl ?? undefined,
      workspacePath: this.workspacePath ?? undefined,
      knowledgeContext: this.knowledgeContext ?? undefined,
      account: this.account,
      availableAgents: this.availableAgents,
      integrations: this.integrations,
      settings: this.settings,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    })
  }
}
