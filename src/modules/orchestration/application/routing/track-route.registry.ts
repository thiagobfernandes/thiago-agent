import type { ExecutionTrackEnum } from '../../../agents/index.js'
import { TaskExecutionNodeEnum } from '../../domain/enums/task-execution-node.enum.js'
import { DEVELOPMENT_ROUTE } from './routes/development.route.js'
import { LEARNING_ROADMAP_ROUTE } from './routes/learning-roadmap.route.js'
import { RESEARCH_ROUTE } from './routes/research.route.js'
import { TEXT_DELIVERY_ROUTE } from './routes/text-delivery.route.js'
import { VALIDATION_ROUTE } from './routes/validation.route.js'
import { VISUAL_ASSET_ROUTE } from './routes/visual-asset.route.js'
import { AfterApprovalEnum, AfterWorkEnum, type ExecutorNodeType, type TrackRouteType } from './track-route.type.js'

// Uma linha por trilha. O spec do registro falha se uma trilha do ExecutionTrackEnum ficar sem declaração.
export const TRACK_ROUTES: readonly TrackRouteType[] = [
  DEVELOPMENT_ROUTE,
  VALIDATION_ROUTE,
  RESEARCH_ROUTE,
  TEXT_DELIVERY_ROUTE,
  VISUAL_ASSET_ROUTE,
  LEARNING_ROADMAP_ROUTE,
]

// Plano sem trilha (Supervisor antigo, diário anterior às trilhas): Developer e revisão, sem exigir cartão.
export const UNTRACKED_ROUTE: Omit<TrackRouteType, 'track'> = {
  requiresCard: false,
  executor: TaskExecutionNodeEnum.DEVELOPER,
  afterWork: AfterWorkEnum.REVIEW,
  afterApproval: AfterApprovalEnum.DOCUMENTATION,
}

const ROUTES_BY_TRACK = new Map(TRACK_ROUTES.map((route) => [route.track, route]))

export function findTrackRoute(track: ExecutionTrackEnum | undefined): Omit<TrackRouteType, 'track'> {
  return (track && ROUTES_BY_TRACK.get(track)) || UNTRACKED_ROUTE
}

// Grava no workspace (código ou relatório de validação): só roda com projeto e cartão confirmados.
export function requiresProjectCard(track: ExecutionTrackEnum | undefined): boolean {
  return findTrackRoute(track).requiresCard
}

// Destinos possíveis depois do planejamento, para as arestas do grafo.
export function listExecutorNodes(): ExecutorNodeType[] {
  return [...new Set([UNTRACKED_ROUTE.executor, ...TRACK_ROUTES.map((route) => route.executor)])]
}
