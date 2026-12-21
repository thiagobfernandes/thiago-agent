import { TaskOriginEnum } from '../../../tasks/index.js'

export type PlanProjectDemandDTO = {
  request: string
}

export type ProjectDemandPlanOutputDTO = {
  reply: string
  demandId?: string
  projectSlug?: string
  taskCodes: string[]
}

export type ApproveProjectDemandDTO = {
  demandId: string
  approvedPlan: string
  origin: TaskOriginEnum
  requesterId?: string
}
