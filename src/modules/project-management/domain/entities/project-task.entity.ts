import type { Operation } from '../../../../shared/agent-kit/domain/operation-policy.js'
export type OperationalRecord = {
  category: Operation
  fingerprint: string
  sensitive: boolean
  specific: boolean
  cardOnly?: boolean
  fetch: boolean
  auditRepositories?: string[]
  complexity?: 'low' | 'medium' | 'high'
  // Repositórios retirados pelo dono depois da aprovação. Só estreita o escopo, por isso fica fora do digest da aprovação.
  withdrawnRepositories?: string[]
  approval?: { digest: string; owner: string; at: string; boardId?: string; cardId?: string }
}

import { randomUUID } from 'node:crypto'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ProjectPriorityEnum } from '../enums/project-priority.enum.js'
import { ProjectTaskStatusEnum } from '../enums/project-task-status.enum.js'
import { ProjectTaskTypeEnum } from '../enums/project-task-type.enum.js'
import { ProjectTaskChecklistItemType } from '../types/project-task-checklist-item.type.js'
import { TaskExternalReferencesType } from '../types/task-external-references.type.js'

export type ProjectTaskPropsType = {
  id: string
  projectId: string
  demandId: string
  operation?: OperationalRecord
  code: string
  title: string
  dueAt?: string
  objective?: string
  description?: string
  type: ProjectTaskTypeEnum
  priority: ProjectPriorityEnum
  status: ProjectTaskStatusEnum
  functionalRequirements: string[]
  technicalRequirements: string[]
  acceptanceCriteria: string[]
  checklist: ProjectTaskChecklistItemType[]
  assignedAgent?: AgentRoleEnum
  createdBy: string
  parentTaskId?: string
  dependsOnTaskIds: string[]
  executionTaskIds: string[]
  externalReferences: TaskExternalReferencesType
  resultSummary?: string
  blockedReason?: string
  totalCostUsd: number
  version: number
  createdAt: Date
  updatedAt: Date
}

export type CreateProjectTaskPropsType = Pick<
  ProjectTaskPropsType,
  | 'projectId'
  | 'code'
  | 'title'
  | 'dueAt'
  | 'objective'
  | 'description'
  | 'type'
  | 'priority'
  | 'functionalRequirements'
  | 'technicalRequirements'
  | 'acceptanceCriteria'
  | 'assignedAgent'
  | 'createdBy'
> & { id?: string; demandId?: string; checklist: string[]; status: ProjectTaskStatusEnum }

// Uma demanda concluída não volta: problema novo vira tarefa nova (ver knowledge/project-management/kanban.md).
const ALLOWED_TRANSITIONS: Record<ProjectTaskStatusEnum, readonly ProjectTaskStatusEnum[]> = {
  [ProjectTaskStatusEnum.BACKLOG]: [
    ProjectTaskStatusEnum.PLANNING,
    ProjectTaskStatusEnum.AWAITING_APPROVAL,
    ProjectTaskStatusEnum.TODO,
    ProjectTaskStatusEnum.CANCELED,
  ],
  [ProjectTaskStatusEnum.PLANNING]: [ProjectTaskStatusEnum.AWAITING_APPROVAL, ProjectTaskStatusEnum.BACKLOG, ProjectTaskStatusEnum.CANCELED],
  [ProjectTaskStatusEnum.AWAITING_APPROVAL]: [ProjectTaskStatusEnum.TODO, ProjectTaskStatusEnum.BACKLOG, ProjectTaskStatusEnum.CANCELED],
  [ProjectTaskStatusEnum.TODO]: [
    ProjectTaskStatusEnum.IN_DEVELOPMENT,
    ProjectTaskStatusEnum.BLOCKED,
    ProjectTaskStatusEnum.BACKLOG,
    ProjectTaskStatusEnum.CANCELED,
  ],
  [ProjectTaskStatusEnum.IN_DEVELOPMENT]: [
    ProjectTaskStatusEnum.IN_REVIEW,
    ProjectTaskStatusEnum.DOCUMENTATION,
    ProjectTaskStatusEnum.BLOCKED,
    ProjectTaskStatusEnum.DONE,
  ],
  [ProjectTaskStatusEnum.IN_REVIEW]: [
    ProjectTaskStatusEnum.IN_DEVELOPMENT,
    ProjectTaskStatusEnum.DOCUMENTATION,
    ProjectTaskStatusEnum.BLOCKED,
    ProjectTaskStatusEnum.DONE,
  ],
  [ProjectTaskStatusEnum.DOCUMENTATION]: [ProjectTaskStatusEnum.DONE, ProjectTaskStatusEnum.BLOCKED],
  [ProjectTaskStatusEnum.BLOCKED]: [
    ProjectTaskStatusEnum.TODO,
    ProjectTaskStatusEnum.IN_DEVELOPMENT,
    ProjectTaskStatusEnum.BACKLOG,
    ProjectTaskStatusEnum.CANCELED,
  ],
  [ProjectTaskStatusEnum.DONE]: [],
  [ProjectTaskStatusEnum.CANCELED]: [],
}

export class ProjectTaskEntity extends BaseEntity<ProjectTaskPropsType> {
  private constructor(projectTaskProps: ProjectTaskPropsType) {
    super(projectTaskProps)
  }

  get operation() {
    return this.props.operation
  }
  setOperation(operation: OperationalRecord) {
    this.props.operation = operation
  }

  static create(createProjectTaskProps: CreateProjectTaskPropsType): ProjectTaskEntity {
    const now = new Date()
    const id = createProjectTaskProps.id ?? randomUUID()
    return new ProjectTaskEntity({
      ...createProjectTaskProps,
      id,
      demandId: createProjectTaskProps.demandId ?? id,
      checklist: createProjectTaskProps.checklist.map((text) => ({ text, done: false })),
      dependsOnTaskIds: [],
      executionTaskIds: [],
      externalReferences: {},
      totalCostUsd: 0,
      version: 1,
      createdAt: now,
      updatedAt: now,
    })
  }

  static restore(projectTaskProps: ProjectTaskPropsType): ProjectTaskEntity {
    return new ProjectTaskEntity({ ...projectTaskProps })
  }

  get projectId(): string {
    return this.props.projectId
  }

  get demandId(): string {
    return this.props.demandId
  }

  get isDemandRoot(): boolean {
    return this.props.demandId === this.props.id
  }

  get code(): string {
    return this.props.code
  }

  get title(): string {
    return this.props.title
  }

  get dueAt() {
    return this.props.dueAt
  }

  get objective(): string | undefined {
    return this.props.objective
  }

  get description(): string | undefined {
    return this.props.description
  }

  get type(): ProjectTaskTypeEnum {
    return this.props.type
  }

  get priority(): ProjectPriorityEnum {
    return this.props.priority
  }

  get status(): ProjectTaskStatusEnum {
    return this.props.status
  }

  get functionalRequirements(): string[] {
    return this.props.functionalRequirements
  }

  get technicalRequirements(): string[] {
    return this.props.technicalRequirements
  }

  get acceptanceCriteria(): string[] {
    return this.props.acceptanceCriteria
  }

  get checklist(): ProjectTaskChecklistItemType[] {
    return this.props.checklist
  }

  get assignedAgent(): AgentRoleEnum | undefined {
    return this.props.assignedAgent
  }

  get createdBy(): string {
    return this.props.createdBy
  }

  get parentTaskId(): string | undefined {
    return this.props.parentTaskId
  }

  get dependsOnTaskIds(): string[] {
    return this.props.dependsOnTaskIds
  }

  get executionTaskIds(): string[] {
    return this.props.executionTaskIds
  }

  get externalReferences(): TaskExternalReferencesType {
    return this.props.externalReferences
  }

  get resultSummary(): string | undefined {
    return this.props.resultSummary
  }

  get blockedReason(): string | undefined {
    return this.props.blockedReason
  }

  get totalCostUsd(): number {
    return this.props.totalCostUsd
  }

  get version(): number {
    return this.props.version
  }

  get updatedAt(): Date {
    return this.props.updatedAt
  }

  get isClosed(): boolean {
    return this.props.status === ProjectTaskStatusEnum.DONE || this.props.status === ProjectTaskStatusEnum.CANCELED
  }

  canMoveTo(targetStatus: ProjectTaskStatusEnum): boolean {
    return ALLOWED_TRANSITIONS[this.props.status].includes(targetStatus)
  }

  // Mesmo status = nada a fazer (evento repetido ou fora de ordem); transição proibida é conflito.
  moveTo(targetStatus: ProjectTaskStatusEnum, blockedReason?: string): boolean {
    if (targetStatus === this.props.status) return false
    if (!this.canMoveTo(targetStatus)) {
      throw new DomainException(
        'move-project-task',
        'invalid status',
        `task ${this.props.code} cannot go from ${this.props.status} to ${targetStatus}`,
        ExceptionStatusEnum.CONFLICT,
      )
    }
    this.props.status = targetStatus
    this.props.blockedReason = targetStatus === ProjectTaskStatusEnum.BLOCKED ? blockedReason : undefined
    this.bumpVersion()
    return true
  }

  structure(parentTaskId: string | undefined, dependsOnTaskIds: string[]): void {
    this.props.parentTaskId = parentTaskId
    this.props.dependsOnTaskIds = dependsOnTaskIds.filter((dependsOnTaskId) => dependsOnTaskId !== this.props.id)
    this.bumpVersion()
  }

  assign(agentRole: AgentRoleEnum): void {
    if (this.props.assignedAgent === agentRole) return
    this.props.assignedAgent = agentRole
    this.bumpVersion()
  }

  linkExecution(executionTaskId: string): void {
    if (this.props.executionTaskIds.includes(executionTaskId)) return
    this.props.executionTaskIds = [...this.props.executionTaskIds, executionTaskId]
    this.bumpVersion()
  }

  recordResult(resultSummary: string | undefined, totalCostUsd: number | undefined): void {
    if (resultSummary) this.props.resultSummary = resultSummary
    if (totalCostUsd) this.props.totalCostUsd += totalCostUsd
    this.bumpVersion()
  }

  // Complemento do dono antes da aprovação: mesma tarefa (id, código e cartão), conteúdo da nova revisão do plano.
  revise(revision: ProjectTaskEntity): void {
    if (this.props.status !== ProjectTaskStatusEnum.AWAITING_APPROVAL)
      throw new DomainException('revise-project-task', 'invalid transition', 'only a plan awaiting approval can be revised', ExceptionStatusEnum.CONFLICT)
    const revisionProps = revision.toProps()
    this.props.title = revisionProps.title
    this.props.dueAt = revisionProps.dueAt
    this.props.objective = revisionProps.objective
    this.props.description = revisionProps.description
    this.props.type = revisionProps.type
    this.props.priority = revisionProps.priority
    this.props.assignedAgent = revisionProps.assignedAgent
    this.props.functionalRequirements = revisionProps.functionalRequirements
    this.props.technicalRequirements = revisionProps.technicalRequirements
    this.props.acceptanceCriteria = revisionProps.acceptanceCriteria
    this.props.checklist = revisionProps.checklist
    this.props.dependsOnTaskIds = revisionProps.dependsOnTaskIds
    this.bumpVersion()
  }

  // Tarefa de uma versão anterior do plano: sai da demanda como registro próprio, cancelado, para quem lê a demanda (aprovação,
  // execução, cartão) só ver a versão atual. O histórico dela continua no próprio id.
  supersede(): void {
    if (this.isDemandRoot)
      throw new DomainException('supersede-project-task', 'invalid transition', 'the demand root is revised, not superseded', ExceptionStatusEnum.CONFLICT)
    this.moveTo(ProjectTaskStatusEnum.CANCELED)
    this.props.demandId = this.props.id
    this.props.parentTaskId = undefined
    this.props.dependsOnTaskIds = []
  }

  withdrawRepositories(repositories: string[]): void {
    if (!this.props.operation) return
    const withdrawnRepositories = [...new Set([...(this.props.operation.withdrawnRepositories ?? []), ...repositories])]
    this.props.operation = { ...this.props.operation, withdrawnRepositories }
    this.props.updatedAt = new Date()
  }

  completeChecklist(): void {
    this.props.checklist = this.props.checklist.map((checklistItem) => ({ ...checklistItem, done: true }))
  }

  linkExternalReferences(externalReferences: TaskExternalReferencesType): void {
    this.props.externalReferences = { ...this.props.externalReferences, ...externalReferences }
    this.props.updatedAt = new Date()
  }

  private bumpVersion(): void {
    this.props.version += 1
    this.props.updatedAt = new Date()
  }
}
