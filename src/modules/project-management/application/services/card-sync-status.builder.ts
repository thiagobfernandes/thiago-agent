import { OutboxStatusEnum, type OutboxMessageEntity } from '../../../../shared/outbox/index.js'
import type { ProjectEntity } from '../../domain/entities/project.entity.js'
import type { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectTaskStatusEnum as Status } from '../../domain/enums/project-task-status.enum.js'

export type CardSyncContextType = {
  project: ProjectEntity
  task: ProjectTaskEntity
  boardEnabled: boolean
  // Última entrega de sincronização do cartão desta tarefa na outbox, se houver.
  delivery?: OutboxMessageEntity
}

// Situação do cartão no Trello, separada do estado da tarefa no NOUS. Só diz "criado" com o id externo gravado; sem id nem
// entrega, o estado é desconhecido, nunca confirmado pelo texto de uma resposta anterior.
export function describeCardSync({ project, task, boardEnabled, delivery }: CardSyncContextType): string {
  if (!boardEnabled) return 'Trello desativado no NOUS'
  if (!project.integrations.trello?.boardId) return 'projeto sem quadro do Trello'
  const cardId = task.externalReferences.trello?.cardId
  if (!cardId) return describeMissingCard(task, delivery)
  if (task.externalReferences.trello?.syncedVersion === task.version) return 'cartão criado e atualizado'
  if (delivery?.status === OutboxStatusEnum.FAILED) return 'cartão criado; a última atualização falhou'
  return 'cartão criado; atualização pendente'
}

// O handler pula a sincronização enquanto o plano espera aprovação; uma entrega pendente aí ainda não vai virar cartão.
function describeMissingCard(task: ProjectTaskEntity, delivery: OutboxMessageEntity | undefined): string {
  if (task.status === Status.AWAITING_APPROVAL) return 'o cartão só é criado depois da aprovação'
  if (delivery?.status === OutboxStatusEnum.FAILED) return 'a criação do cartão falhou'
  if (delivery?.status === OutboxStatusEnum.PENDING) return 'criação do cartão pendente'
  if (task.status === Status.CANCELED) return 'sem cartão (demanda cancelada)'
  return 'situação do cartão desconhecida'
}
