import { ProjectTaskStatusEnum } from '../enums/project-task-status.enum.js'

export type TrelloProjectIntegrationType = {
  boardId: string
  listIds: Partial<Record<ProjectTaskStatusEnum, string>>
  labelIds: Record<string, string>
}

export type ProjectIntegrationsType = {
  trello?: TrelloProjectIntegrationType
  slack?: { channelId: string }
  tbfernandes?: { projectId: string; goalId?: string; milestoneId?: string }
}
