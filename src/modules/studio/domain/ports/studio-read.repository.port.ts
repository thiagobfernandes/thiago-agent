import type {
  StudioAgentRunFilterType,
  StudioAgentRunType,
  StudioAgentType,
  StudioInboxType,
  StudioMessageType,
  StudioOverviewType,
  StudioProjectType,
  StudioTaskDetailType,
  StudioTaskFilterType,
  StudioTaskType,
} from '../types/studio.type.js'

export abstract class StudioReadRepositoryPort {
  abstract findOverview(since: Date): Promise<StudioOverviewType>
  abstract findProjects(): Promise<StudioProjectType[]>
  abstract findTasks(studioTaskFilter: StudioTaskFilterType): Promise<StudioTaskType[]>
  abstract findTaskByCode(code: string): Promise<StudioTaskDetailType | undefined>
  abstract findInbox(): Promise<StudioInboxType>
  abstract findAgentRuns(studioAgentRunFilter: StudioAgentRunFilterType): Promise<StudioAgentRunType[]>
  abstract findAgents(since: Date): Promise<StudioAgentType[]>
  abstract findMessages(requesterId: string, after: Date | undefined, limit: number, before?: string, since?: string): Promise<StudioMessageType[]>
}
