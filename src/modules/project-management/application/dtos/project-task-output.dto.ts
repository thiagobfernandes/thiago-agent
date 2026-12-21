import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectTaskStatusEnum } from '../../domain/enums/project-task-status.enum.js'
import { ProjectTaskTypeEnum } from '../../domain/enums/project-task-type.enum.js'
import { TaskExternalReferencesType } from '../../domain/types/task-external-references.type.js'

export class ProjectTaskOutputDTO {
  id: string
  projectId: string
  demandId: string
  code: string
  title: string
  type: ProjectTaskTypeEnum
  priority: ProjectPriorityEnum
  status: ProjectTaskStatusEnum
  objective?: string
  assignedAgent?: string
  createdBy: string
  parentTaskId?: string
  resultSummary?: string
  blockedReason?: string
  acceptanceCriteria: string[]
  dependsOnTaskIds: string[]
  executionTaskIds: string[]
  externalReferences: TaskExternalReferencesType
  totalCostUsd: number
  version: number
  createdAt: Date
  updatedAt: Date

  static fromEntity(projectTaskEntity: ProjectTaskEntity): ProjectTaskOutputDTO {
    const projectTaskProps = projectTaskEntity.toProps()
    const projectTaskOutputDTO = new ProjectTaskOutputDTO()
    projectTaskOutputDTO.id = projectTaskProps.id
    projectTaskOutputDTO.projectId = projectTaskProps.projectId
    projectTaskOutputDTO.demandId = projectTaskProps.demandId
    projectTaskOutputDTO.code = projectTaskProps.code
    projectTaskOutputDTO.title = projectTaskProps.title
    projectTaskOutputDTO.type = projectTaskProps.type
    projectTaskOutputDTO.priority = projectTaskProps.priority
    projectTaskOutputDTO.status = projectTaskProps.status
    projectTaskOutputDTO.objective = projectTaskProps.objective
    projectTaskOutputDTO.assignedAgent = projectTaskProps.assignedAgent
    projectTaskOutputDTO.createdBy = projectTaskProps.createdBy
    projectTaskOutputDTO.parentTaskId = projectTaskProps.parentTaskId
    projectTaskOutputDTO.resultSummary = projectTaskProps.resultSummary
    projectTaskOutputDTO.blockedReason = projectTaskProps.blockedReason
    projectTaskOutputDTO.acceptanceCriteria = projectTaskProps.acceptanceCriteria
    projectTaskOutputDTO.dependsOnTaskIds = projectTaskProps.dependsOnTaskIds
    projectTaskOutputDTO.executionTaskIds = projectTaskProps.executionTaskIds
    projectTaskOutputDTO.externalReferences = projectTaskProps.externalReferences
    projectTaskOutputDTO.totalCostUsd = projectTaskProps.totalCostUsd
    projectTaskOutputDTO.version = projectTaskProps.version
    projectTaskOutputDTO.createdAt = projectTaskProps.createdAt
    projectTaskOutputDTO.updatedAt = projectTaskProps.updatedAt
    return projectTaskOutputDTO
  }
}
