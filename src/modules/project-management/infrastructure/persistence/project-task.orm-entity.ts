import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectTaskStatusEnum } from '../../domain/enums/project-task-status.enum.js'
import { ProjectTaskTypeEnum } from '../../domain/enums/project-task-type.enum.js'

@Entity('project_tasks')
@Index('idx_project_tasks_project_status', ['projectId', 'status'])
@Index('idx_project_tasks_demand_id', ['demandId'])
@Index('idx_project_tasks_code', ['code'], { unique: true })
export class ProjectTaskOrmEntity {
  @PrimaryColumn({ type: 'uuid' })
  id: string

  @Column({ type: 'uuid', name: 'project_id' })
  projectId: string

  @Column({ type: 'uuid', name: 'demand_id' })
  demandId: string

  @Column({ type: 'jsonb', nullable: true })
  operation: ProjectTaskEntity['operation'] | null

  @Column({ type: 'text' })
  code: string

  @Column({ type: 'text' })
  title: string

  @Column({ type: 'text', nullable: true })
  objective: string | null

  @Column({ type: 'timestamptz', name: 'due_at', nullable: true })
  dueAt: Date | null

  @Column({ type: 'text', nullable: true })
  description: string | null

  @Column({ type: 'enum', enum: ProjectTaskTypeEnum, enumName: 'project_task_type_enum' })
  type: ProjectTaskTypeEnum

  @Column({ type: 'enum', enum: ProjectPriorityEnum, enumName: 'project_priority_enum' })
  priority: ProjectPriorityEnum

  @Column({ type: 'enum', enum: ProjectTaskStatusEnum, enumName: 'project_task_status_enum' })
  status: ProjectTaskStatusEnum

  @Column({ type: 'jsonb', name: 'functional_requirements', default: '[]' })
  functionalRequirements: string[]

  @Column({ type: 'jsonb', name: 'technical_requirements', default: '[]' })
  technicalRequirements: string[]

  @Column({ type: 'jsonb', name: 'acceptance_criteria', default: '[]' })
  acceptanceCriteria: string[]

  @Column({ type: 'jsonb', default: '[]' })
  checklist: Array<{ text: string; done: boolean }>

  @Column({ type: 'enum', enum: AgentRoleEnum, enumName: 'agent_role_enum', name: 'assigned_agent', nullable: true })
  assignedAgent: AgentRoleEnum | null

  @Column({ type: 'text', name: 'created_by' })
  createdBy: string

  @Column({ type: 'uuid', name: 'parent_task_id', nullable: true })
  parentTaskId: string | null

  @Column({ type: 'jsonb', name: 'depends_on_task_ids', default: '[]' })
  dependsOnTaskIds: string[]

  @Column({ type: 'jsonb', name: 'execution_task_ids', default: '[]' })
  executionTaskIds: string[]

  @Column({ type: 'jsonb', name: 'external_references', default: {}, update: false })
  externalReferences: ProjectTaskEntity['externalReferences']

  @Column({ type: 'text', name: 'result_summary', nullable: true })
  resultSummary: string | null

  @Column({ type: 'text', name: 'blocked_reason', nullable: true })
  blockedReason: string | null

  @Column({ type: 'numeric', name: 'total_cost_usd', precision: 12, scale: 6, default: 0 })
  totalCostUsd: number

  @Column({ type: 'integer', default: 1 })
  version: number

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date

  static fromModel(model: ProjectTaskEntity): ProjectTaskOrmEntity {
    const props = model.toProps()
    const entity = new ProjectTaskOrmEntity()
    Object.assign(entity, {
      id: props.id,
      projectId: props.projectId,
      demandId: props.demandId,
      operation: props.operation ?? null,
      code: props.code,
      title: props.title,
      dueAt: props.dueAt ? new Date(props.dueAt) : null,
      objective: props.objective ?? null,
      description: props.description ?? null,
      type: props.type,
      priority: props.priority,
      status: props.status,
      functionalRequirements: props.functionalRequirements,
      technicalRequirements: props.technicalRequirements,
      acceptanceCriteria: props.acceptanceCriteria,
      checklist: props.checklist,
      assignedAgent: props.assignedAgent ?? null,
      createdBy: props.createdBy,
      parentTaskId: props.parentTaskId ?? null,
      dependsOnTaskIds: props.dependsOnTaskIds,
      executionTaskIds: props.executionTaskIds,
      externalReferences: props.externalReferences,
      resultSummary: props.resultSummary ?? null,
      blockedReason: props.blockedReason ?? null,
      totalCostUsd: props.totalCostUsd,
      version: props.version,
      createdAt: props.createdAt,
      updatedAt: props.updatedAt,
    })
    return entity
  }

  toModel(): ProjectTaskEntity {
    return ProjectTaskEntity.restore({
      id: this.id,
      projectId: this.projectId,
      demandId: this.demandId,
      operation: this.operation ?? undefined,
      code: this.code,
      title: this.title,
      dueAt: this.dueAt?.toISOString(),
      objective: this.objective ?? undefined,
      description: this.description ?? undefined,
      type: this.type,
      priority: this.priority,
      status: this.status,
      functionalRequirements: this.functionalRequirements,
      technicalRequirements: this.technicalRequirements,
      acceptanceCriteria: this.acceptanceCriteria,
      checklist: this.checklist,
      assignedAgent: this.assignedAgent ?? undefined,
      createdBy: this.createdBy,
      parentTaskId: this.parentTaskId ?? undefined,
      dependsOnTaskIds: this.dependsOnTaskIds,
      executionTaskIds: this.executionTaskIds,
      externalReferences: this.externalReferences,
      resultSummary: this.resultSummary ?? undefined,
      blockedReason: this.blockedReason ?? undefined,
      totalCostUsd: Number(this.totalCostUsd),
      version: this.version,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    })
  }
}
