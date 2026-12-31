import type { ExecutionTrackEnum } from '../../../agents/index.js'
import type { TaskExecutionNodeEnum } from '../../domain/enums/task-execution-node.enum.js'

// O que vem depois do trabalho do executor.
export enum AfterWorkEnum {
  // Sempre passa pelo Reviewer, mesmo sem arquivo alterado.
  REVIEW = 'review',
  // Reviewer só se o executor alterou arquivos; sem alteração, direto ao Finalizer.
  REVIEW_IF_CHANGED = 'review_if_changed',
  // Direto ao Finalizer (não há código para revisar nem documentar).
  FINALIZE = 'finalize',
  // O próprio executor escreve a resposta final.
  END = 'end',
}

// O que vem depois da revisão aprovada.
export enum AfterApprovalEnum {
  DOCUMENTATION = 'documentation',
  FINALIZE = 'finalize',
}

// Nós que podem executar o trabalho de uma trilha.
export type ExecutorNodeType = TaskExecutionNodeEnum.DEVELOPER | TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT

// Tudo o que diferencia uma trilha no grafo. Trilha nova = uma declaração nova em routes/, sem mexer nas rotas.
export type TrackRouteType = {
  readonly track: ExecutionTrackEnum
  // Grava no workspace: só roda com projeto e cartão confirmados no Trello.
  readonly requiresCard: boolean
  readonly executor: ExecutorNodeType
  readonly afterWork: AfterWorkEnum
  readonly afterApproval: AfterApprovalEnum
}
