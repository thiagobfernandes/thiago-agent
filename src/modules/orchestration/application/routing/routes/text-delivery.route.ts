import { ExecutionTrackEnum } from '../../../../agents/index.js'
import { TaskExecutionNodeEnum } from '../../../domain/enums/task-execution-node.enum.js'
import { AfterApprovalEnum, AfterWorkEnum, type TrackRouteType } from '../track-route.type.js'

export const TEXT_DELIVERY_ROUTE: TrackRouteType = {
  track: ExecutionTrackEnum.TEXT_DELIVERY,
  requiresCard: false,
  executor: TaskExecutionNodeEnum.DEVELOPER,
  afterWork: AfterWorkEnum.REVIEW_IF_CHANGED,
  afterApproval: AfterApprovalEnum.DOCUMENTATION,
}
