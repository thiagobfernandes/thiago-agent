import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { ProjectManagerPlanningDefinition } from './project-manager.definition.js'
import { ProjectManagerModeEnum } from './project-manager.enums.js'

export type ProjectSnapshotType = {
  slug: string
  name: string
  taskPrefix: string
  category: string
  status: string
  priority: string
  description?: string
  objectives: string[]
}

export type ProjectTaskSnapshotType = {
  code: string
  title: string
  status: string
  priority: string
  type: string
  assignedAgent?: string
  dependsOn: string[]
  updatedAt: string
}

export type ProjectManagerInputType = {
  tools?: readonly import('../../../shared/agent-kit/domain/agent-tool.js').AgentCustomToolType[]
  mode: ProjectManagerModeEnum
  request: string
  projects: ProjectSnapshotType[]
  tasks: ProjectTaskSnapshotType[]
  recentActivities: string[]
  // Diretório do projeto: o Atlas lê o código e as regras dele antes de planejar. Sem ele, planeja sem ferramentas de leitura.
  workspacePath?: string
  // Outras pastas da máquina que ele pode ler ao planejar (nunca as de projeto profissional ou confidencial).
  readablePaths?: string[]
}

export type ProjectManagerOutputType = AgentOutputType<typeof ProjectManagerPlanningDefinition>
export type PlannedTaskType = NonNullable<ProjectManagerOutputType['tasks']>[number]
