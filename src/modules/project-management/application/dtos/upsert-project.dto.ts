import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectStatusEnum } from '../../domain/enums/project-status.enum.js'
import { ProjectIntegrationsType } from '../../domain/types/project-integrations.type.js'

export type UpsertProjectDTO = {
  name: string
  slug: string
  taskPrefix: string
  description?: string
  objectives?: string[]
  status?: ProjectStatusEnum
  category: ProjectCategoryEnum
  priority?: ProjectPriorityEnum
  repositoryUrl?: string
  workspacePath?: string
  knowledgeContext?: string
  account?: AgentAccountEnum
  availableAgents?: AgentRoleEnum[]
  integrations?: Pick<ProjectIntegrationsType, 'tbfernandes' | 'slack'>
  settings?: Record<string, unknown>
}
