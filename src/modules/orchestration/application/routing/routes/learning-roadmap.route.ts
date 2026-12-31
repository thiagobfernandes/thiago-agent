import { ExecutionTrackEnum } from '../../../../agents/index.js'
import { TaskExecutionNodeEnum } from '../../../domain/enums/task-execution-node.enum.js'
import { AfterApprovalEnum, AfterWorkEnum, type TrackRouteType } from '../track-route.type.js'

// Roadmap não passa por Reviewer/Documentation/Finalizer: não altera código e o próprio agente escreve a resposta.
export const LEARNING_ROADMAP_ROUTE: TrackRouteType = {
  track: ExecutionTrackEnum.LEARNING_ROADMAP,
  requiresCard: false,
  executor: TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT,
  afterWork: AfterWorkEnum.END,
  afterApproval: AfterApprovalEnum.DOCUMENTATION,
}
