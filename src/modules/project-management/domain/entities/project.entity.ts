import { randomUUID } from 'node:crypto'
import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ProjectCategoryEnum } from '../enums/project-category.enum.js'
import { ProjectPriorityEnum } from '../enums/project-priority.enum.js'
import { ProjectStatusEnum } from '../enums/project-status.enum.js'
import { ProjectIntegrationsType, TrelloProjectIntegrationType } from '../types/project-integrations.type.js'
import type { RepositoryHostType } from '../types/repository-host.type.js'
import { RepositoryAuthenticationEnum } from '../enums/repository-authentication.enum.js'

export type ProjectPropsType = {
  id: string
  name: string
  slug: string
  taskPrefix: string
  description?: string
  objectives: string[]
  status: ProjectStatusEnum
  category: ProjectCategoryEnum
  priority: ProjectPriorityEnum
  repositoryUrl?: string
  workspacePath?: string
  knowledgeContext?: string
  account: AgentAccountEnum
  availableAgents: AgentRoleEnum[]
  integrations: ProjectIntegrationsType
  settings: Record<string, unknown>
  createdAt: Date
  updatedAt: Date
}

export type ProjectDefinitionPropsType = Omit<ProjectPropsType, 'id' | 'createdAt' | 'updatedAt' | 'integrations'> & {
  integrations?: ProjectIntegrationsType
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const TASK_PREFIX_PATTERN = /^[A-Z][A-Z0-9]{1,5}$/

export class ProjectEntity extends BaseEntity<ProjectPropsType> {
  private constructor(projectProps: ProjectPropsType) {
    super(projectProps)
  }

  static create(projectDefinitionProps: ProjectDefinitionPropsType): ProjectEntity {
    ProjectEntity.validateDefinition(projectDefinitionProps)
    const now = new Date()
    return new ProjectEntity({
      ...projectDefinitionProps,
      integrations: projectDefinitionProps.integrations ?? {},
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    })
  }

  static restore(projectProps: ProjectPropsType): ProjectEntity {
    return new ProjectEntity({ ...projectProps })
  }

  get name(): string {
    return this.props.name
  }

  get slug(): string {
    return this.props.slug
  }

  get taskPrefix(): string {
    return this.props.taskPrefix
  }

  get description(): string | undefined {
    return this.props.description
  }

  get objectives(): string[] {
    return this.props.objectives
  }

  get status(): ProjectStatusEnum {
    return this.props.status
  }

  get category(): ProjectCategoryEnum {
    return this.props.category
  }

  get priority(): ProjectPriorityEnum {
    return this.props.priority
  }

  get workspacePath(): string | undefined {
    return this.props.workspacePath
  }

  get knowledgeContext(): string | undefined {
    return this.props.knowledgeContext
  }

  get account(): AgentAccountEnum {
    return this.props.account
  }

  get availableAgents(): AgentRoleEnum[] {
    return this.props.availableAgents
  }

  get integrations(): ProjectIntegrationsType {
    return this.props.integrations
  }

  get settings(): Record<string, unknown> {
    return this.props.settings
  }

  get aliases(): string[] {
    return Array.isArray(this.settings.aliases)
      ? this.settings.aliases.filter((value): value is string => typeof value === 'string' && value.trim().length >= 2)
      : []
  }

  get repositoryHost(): RepositoryHostType | undefined {
    const repositoryHost = this.settings.repositoryHost as Partial<RepositoryHostType> | undefined
    if (!repositoryHost?.provider || !repositoryHost.organization) return undefined
    if (!repositoryHost.tokenEnv && repositoryHost.authentication !== RepositoryAuthenticationEnum.GH_CLI) return undefined
    return repositoryHost as RepositoryHostType
  }

  get hostRepositories(): string[] {
    if (this.repositories.length > 0) return this.repositories
    const defaultRepository = this.repositoryHost?.defaultRepository
    return defaultRepository ? [defaultRepository] : []
  }

  get repositories(): string[] {
    return Array.isArray(this.settings.repositories)
      ? this.settings.repositories.filter((value): value is string => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(value))
      : []
  }

  get isActive(): boolean {
    return this.props.status === ProjectStatusEnum.ACTIVE
  }

  // Redefinir o projeto preserva os vínculos já provisionados (quadro, canal) que o arquivo de cadastro não conhece.
  redefine(projectDefinitionProps: ProjectDefinitionPropsType): void {
    ProjectEntity.validateDefinition(projectDefinitionProps)
    const integrations = { ...this.props.integrations, ...projectDefinitionProps.integrations }
    Object.assign(this.props, { ...projectDefinitionProps, integrations, updatedAt: new Date() })
  }

  linkTrelloBoard(trelloProjectIntegration: TrelloProjectIntegrationType): void {
    this.props.integrations = { ...this.props.integrations, trello: trelloProjectIntegration }
    this.touch()
  }

  linkSlackChannel(channelId: string): void {
    this.props.integrations = { ...this.props.integrations, slack: { channelId } }
    this.touch()
  }

  findSettingNumber(settingName: string): number | undefined {
    const settingValue = this.props.settings[settingName]
    return typeof settingValue === 'number' && settingValue > 0 ? settingValue : undefined
  }

  private static validateDefinition(projectDefinitionProps: ProjectDefinitionPropsType): void {
    if (!projectDefinitionProps.name.trim()) throw invalidProject('name is required')
    if (!SLUG_PATTERN.test(projectDefinitionProps.slug)) throw invalidProject('slug must be lowercase kebab-case')
    if (!TASK_PREFIX_PATTERN.test(projectDefinitionProps.taskPrefix)) throw invalidProject('task prefix must have 2 to 6 uppercase letters or digits')
  }

  private touch(): void {
    this.props.updatedAt = new Date()
  }
}

function invalidProject(detail: string): DomainException {
  return new DomainException('define-project', 'invalid project', detail, ExceptionStatusEnum.BAD_REQUEST)
}
