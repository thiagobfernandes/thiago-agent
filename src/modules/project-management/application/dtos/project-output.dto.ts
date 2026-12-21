import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectStatusEnum } from '../../domain/enums/project-status.enum.js'
import { ProjectIntegrationsType } from '../../domain/types/project-integrations.type.js'

export class ProjectOutputDTO {
  id: string
  name: string
  slug: string
  taskPrefix: string
  status: ProjectStatusEnum
  category: ProjectCategoryEnum
  priority: ProjectPriorityEnum
  account: AgentAccountEnum
  description?: string
  objectives: string[]
  availableAgents: string[]
  integrations: ProjectIntegrationsType
  createdAt: Date
  updatedAt: Date

  // Caminho do workspace, contexto e configurações ficam fora: são internos da execução.
  static fromEntity(projectEntity: ProjectEntity): ProjectOutputDTO {
    const projectProps = projectEntity.toProps()
    const projectOutputDTO = new ProjectOutputDTO()
    projectOutputDTO.id = projectProps.id
    projectOutputDTO.name = projectProps.name
    projectOutputDTO.slug = projectProps.slug
    projectOutputDTO.taskPrefix = projectProps.taskPrefix
    projectOutputDTO.status = projectProps.status
    projectOutputDTO.category = projectProps.category
    projectOutputDTO.priority = projectProps.priority
    projectOutputDTO.account = projectProps.account
    projectOutputDTO.description = projectProps.description
    projectOutputDTO.objectives = projectProps.objectives
    projectOutputDTO.availableAgents = projectProps.availableAgents
    projectOutputDTO.integrations = projectProps.integrations
    projectOutputDTO.createdAt = projectProps.createdAt
    projectOutputDTO.updatedAt = projectProps.updatedAt
    return projectOutputDTO
  }
}
