import { ExecutionTrackEnum } from '../../../../agents/index.js'
import { TaskExecutionNodeEnum } from '../../../domain/enums/task-execution-node.enum.js'
import { AfterApprovalEnum, AfterWorkEnum, type TrackRouteType } from '../track-route.type.js'

// A validação só grava o relatório e os arquivos de teste (garantido pelo hook e pelo diário): não há código para revisar nem documentar.
export const VALIDATION_ROUTE: TrackRouteType = {
  track: ExecutionTrackEnum.VALIDATION,
  requiresCard: true,
  executor: TaskExecutionNodeEnum.DEVELOPER,
  afterWork: AfterWorkEnum.FINALIZE,
  afterApproval: AfterApprovalEnum.DOCUMENTATION,
}
