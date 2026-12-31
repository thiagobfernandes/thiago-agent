import { ExecutionTrackEnum } from '../../../../agents/index.js'
import { TaskExecutionNodeEnum } from '../../../domain/enums/task-execution-node.enum.js'
import { AfterApprovalEnum, AfterWorkEnum, type TrackRouteType } from '../track-route.type.js'

export const DEVELOPMENT_ROUTE: TrackRouteType = {
  track: ExecutionTrackEnum.DEVELOPMENT,
  requiresCard: true,
  executor: TaskExecutionNodeEnum.DEVELOPER,
  afterWork: AfterWorkEnum.REVIEW,
  afterApproval: AfterApprovalEnum.DOCUMENTATION,
}
