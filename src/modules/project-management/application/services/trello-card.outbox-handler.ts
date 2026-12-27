import { Injectable, OnModuleInit } from '@nestjs/common'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { OutboxHandlerOutcomeEnum, OutboxHandlerRegistry, OutboxMessageEntity, OutboxService } from '../../../../shared/outbox/index.js'
import type { BoardCardType, BoardCardUpdateType } from '../../domain/types/project-board.type.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectIntegrationTargetEnum } from '../../domain/enums/project-integration-target.enum.js'
import { ProjectTaskStatusEnum } from '../../domain/enums/project-task-status.enum.js'
import { ProjectBoardPort } from '../../domain/ports/project-board.port.js'
import { ProjectRepositoryPort } from '../../domain/ports/project.repository.port.js'
import { TaskActivityRepositoryPort } from '../../domain/ports/task-activity.repository.port.js'
import { ProjectTaskRepositoryPort } from '../../domain/ports/project-task.repository.port.js'
import { PlanRevisionRepositoryPort } from '../../domain/ports/plan-revision.repository.port.js'
import { TrelloProjectIntegrationType } from '../../domain/types/project-integrations.type.js'
import { buildCardDescription, buildCardLabelKeys, buildCardName } from './project-card.builder.js'
import { TRELLO_CARD_COMMENT_OPERATION, TRELLO_CARD_SYNC_OPERATION } from './project-task-tracker.service.js'

const CHECKLIST_NAME = 'Checklist'
const EXECUTABLE_STATUSES: readonly ProjectTaskStatusEnum[] = [
  ProjectTaskStatusEnum.TODO,
  ProjectTaskStatusEnum.IN_DEVELOPMENT,
  ProjectTaskStatusEnum.IN_REVIEW,
  ProjectTaskStatusEnum.DOCUMENTATION,
]

type CardContextType = { projectEntity: ProjectEntity; projectTaskEntity: ProjectTaskEntity; trelloIntegration: TrelloProjectIntegrationType }

// Lê sempre o estado atual da tarefa: entregas atrasadas ou repetidas convergem para o mesmo cartão.
@Injectable()
export class TrelloCardOutboxHandler implements OnModuleInit {
  constructor(
    private readonly outboxHandlerRegistry: OutboxHandlerRegistry,
    private readonly projectBoard: ProjectBoardPort,
    private readonly projectRepository: ProjectRepositoryPort,
    private readonly projectTaskRepository: ProjectTaskRepositoryPort,
    private readonly outbox: OutboxService,
    private readonly activities: TaskActivityRepositoryPort,
    private readonly planRevisions: PlanRevisionRepositoryPort,
  ) {}

  onModuleInit(): void {
    this.outboxHandlerRegistry.register(ProjectIntegrationTargetEnum.TRELLO, (outboxMessageEntity) => this.handle(outboxMessageEntity))
  }

  private async handle(outboxMessageEntity: OutboxMessageEntity): Promise<OutboxHandlerOutcomeEnum> {
    if (!this.projectBoard.isEnabled()) throw Error('Trello indisponível. Sincronização pendente.')
    const cardContext = await this.findCardContext(String(outboxMessageEntity.payload.projectTaskId))
    if (!cardContext) return OutboxHandlerOutcomeEnum.SKIPPED
    if (outboxMessageEntity.operation === TRELLO_CARD_COMMENT_OPERATION)
      return this.addComment(cardContext, String(outboxMessageEntity.payload.text), outboxMessageEntity.id)
    if (outboxMessageEntity.operation !== TRELLO_CARD_SYNC_OPERATION) throw new Error('Operação Trello desconhecida')
    // Reconciliação manual não leva versão e sempre lê o quadro. Eventos já cobertos pelo cursor dispensam outra escrita.
    const deliveredVersion = cardContext.projectTaskEntity.externalReferences.trello?.syncedVersion
    if (typeof outboxMessageEntity.payload.taskVersion !== 'number' || deliveredVersion !== cardContext.projectTaskEntity.version)
      await this.syncCard(cardContext)
    await this.releaseReadyTask(cardContext)
    return OutboxHandlerOutcomeEnum.DONE
  }

  // A gravação do cartão pode ter funcionado mesmo se a entrega à fila falhou. Vale para qualquer etapa em execução: a resposta do
  // dono cria a execução com a tarefa já em desenvolvimento. A chave por execução impede uma segunda entrada na fila.
  private async releaseReadyTask({ projectTaskEntity: task, trelloIntegration }: CardContextType): Promise<void> {
    const taskId = task.executionTaskIds.at(-1)
    if (!EXECUTABLE_STATUSES.includes(task.status) || !taskId) return
    const saved = await this.projectTaskRepository.findOneById(task.id)
    if (!EXECUTABLE_STATUSES.includes(saved.status) || saved.executionTaskIds.at(-1) !== taskId) return
    const ref = saved.externalReferences.trello
    if (!ref?.cardId || ref.boardId !== trelloIntegration.boardId || !ref.listId || ref.listId !== trelloIntegration.listIds[saved.status])
      throw new Error('Vínculo do cartão não confirmado')
    await this.outbox.enqueue({ target: 'task-queue', operation: 'enqueue', idempotencyKey: 'task-queue:' + taskId, payload: { taskId } })
  }

  private async findCardContext(projectTaskId: string): Promise<CardContextType | undefined> {
    const projectTaskEntity = await this.projectTaskRepository.findOneById(projectTaskId)
    const projectEntity = await this.projectRepository.findOneById(projectTaskEntity.projectId)
    if (
      !projectEntity.isActive ||
      [ProjectTaskStatusEnum.AWAITING_APPROVAL, ProjectTaskStatusEnum.PLANNING, ProjectTaskStatusEnum.BACKLOG].includes(projectTaskEntity.status)
    )
      return undefined
    const trelloIntegration = projectEntity.integrations.trello
    const reference = projectTaskEntity.externalReferences.trello
    if (reference && reference.boardId !== trelloIntegration?.boardId) throw new Error('Quadro divergente')
    if (!trelloIntegration) throw Error('Quadro Trello ainda não vinculado')
    return { projectEntity, projectTaskEntity, trelloIntegration }
  }

  private async addComment(cardContext: CardContextType, text: string, deliveryId: string): Promise<OutboxHandlerOutcomeEnum> {
    const cardId = cardContext.projectTaskEntity.externalReferences.trello?.cardId
    if (!cardId) {
      if (cardContext.projectTaskEntity.status === ProjectTaskStatusEnum.CANCELED) return OutboxHandlerOutcomeEnum.SKIPPED
      throw new Error('Aguardando criação do cartão')
    }
    const boardId = cardContext.trelloIntegration.boardId
    if (!(await this.projectBoard.listCards(boardId)).some((c) => c.id === cardId && !c.closed)) throw new Error('Cartão fora do quadro ativo')
    const marker = '[NOUS ' + deliveryId + ']'
    if ((await this.projectBoard.listBoardActions(boardId)).some((a) => a.cardId === cardId && a.type === 'commentCard' && a.text?.endsWith(marker)))
      return OutboxHandlerOutcomeEnum.DONE
    await this.projectBoard.addComment(cardId, redactSecretText(text) + '\n' + marker)
    return OutboxHandlerOutcomeEnum.DONE
  }

  private async syncCard(cardContext: CardContextType): Promise<void> {
    const card = await this.findExistingCard(cardContext)
    if (card) {
      if (!card.closed) await this.replayTransitions(cardContext, card)
      await this.updateCard(cardContext, card)
      return
    }
    await this.createCard(cardContext)
  }

  // Reproduz a ordem do banco inclusive quando o worker recebe primeiro o evento mais novo.
  // Só a última etapa atualiza conteúdo e checklist. O cursor avança após cada movimento confirmado.
  private async replayTransitions(context: CardContextType, card: BoardCardType) {
    const task = context.projectTaskEntity
    const cursor = task.externalReferences.trello?.syncedVersion ?? 0
    if (cursor >= task.version) return
    const changes = await this.activities.findTransitions(task.id, cursor, task.version)
    if (changes.at(-1)?.toStatus === task.status) changes.pop()
    const managed = new Set(Object.values(context.trelloIntegration.labelIds))
    const retained = card.labelIds.filter((id) => !managed.has(id))
    for (const change of changes) {
      const { toStatus, taskVersion } = change.toProps()
      if (!toStatus || !taskVersion) continue
      const listId = context.trelloIntegration.listIds[toStatus]
      if (!listId) throw new Error('Lista Trello não vinculada')
      if (card.listId !== listId) {
        const labels = buildCardLabelKeys(task, toStatus)
          .map((key) => context.trelloIntegration.labelIds[key])
          .filter((id): id is string => Boolean(id))
        const movement = { listId, labelIds: [...retained, ...labels] }
        await this.projectBoard.updateCard(card.id, movement)
        Object.assign(card, movement)
      }
      await this.saveCardReference(context, card.id, listId, undefined, taskVersion)
    }
  }

  // Se o cartão foi criado mas a gravação do vínculo falhou, a retentativa acha o cartão pelo código em vez de duplicar.
  private async findExistingCard(cardContext: CardContextType): Promise<BoardCardType | undefined> {
    const codePrefix = `[${cardContext.projectTaskEntity.code}]`
    const boardCards = await this.projectBoard.listCards(cardContext.trelloIntegration.boardId)
    const linked = cardContext.projectTaskEntity.externalReferences.trello?.cardId
    if (linked) {
      if (!boardCards.some((card) => card.id === linked)) throw new Error('Cartão não pertence mais ao quadro vinculado')
      return boardCards.find((c) => c.id === linked)
    }
    const candidates = boardCards.filter(
      (card) => card.name.startsWith(codePrefix) || card.description?.includes('NOUS-ID ' + cardContext.projectTaskEntity.id),
    )
    if (candidates.length > 1 || (candidates[0] && !candidates[0].description?.includes('NOUS-ID ' + cardContext.projectTaskEntity.id)))
      throw new Error('Conflito de código no quadro')
    if (!candidates.length && boardCards.some((c) => !c.closed && c.name.trim().toLowerCase() === cardContext.projectTaskEntity.title.trim().toLowerCase()))
      throw Error('Possível duplicata sem vínculo. Confira o cartão existente.')
    const existingCard = candidates[0]
    if (existingCard) await this.saveCardReference(cardContext, existingCard.id)
    return existingCard
  }

  private async createCard(cardContext: CardContextType): Promise<void> {
    const listId = this.findListId(cardContext)
    if (!listId) {
      if (cardContext.projectTaskEntity.status === ProjectTaskStatusEnum.CANCELED) return
      throw new Error('Lista Trello não vinculada')
    }
    const boardCard = await this.projectBoard.createCard({ listId, ...(await this.buildCardContent(cardContext)) })
    const checklistId = await this.createChecklist(cardContext.projectTaskEntity, boardCard.id)
    await this.saveCardReference(cardContext, boardCard.id, listId, checklistId)
  }

  private async updateCard(cardContext: CardContextType, card: BoardCardType): Promise<void> {
    const cardId = card.id
    const isCanceled = cardContext.projectTaskEntity.status === ProjectTaskStatusEnum.CANCELED
    const listId = isCanceled ? undefined : this.findListId(cardContext)
    if (card.closed) {
      if (isCanceled) return
      throw new Error('Cartão arquivado. Confira o vínculo antes de continuar.')
    }
    if (!isCanceled && !listId) throw new Error('Lista Trello não vinculada')
    const content = await this.buildCardContent(cardContext)
    const managed = new Set(Object.values(cardContext.trelloIntegration.labelIds))
    const retained = card.labelIds.filter((id) => !managed.has(id))
    const adopted = cardContext.projectTaskEntity.externalReferences.trello?.adopted
    const prefix = '[' + cardContext.projectTaskEntity.code + '] '
    const patch: BoardCardUpdateType = {
      ...content,
      ...(adopted ? { name: card.name.startsWith(prefix) ? card.name : prefix + card.name, description: undefined } : {}),
      labelIds: [...retained, ...content.labelIds],
      listId,
      closed: isCanceled || undefined,
      dueComplete: cardContext.projectTaskEntity.status === ProjectTaskStatusEnum.DONE || undefined,
    }
    if (needsCardUpdate(card, patch)) await this.projectBoard.updateCard(cardId, patch)
    if (listId) {
      const checklistId = await this.createChecklist(cardContext.projectTaskEntity, cardId)
      await this.saveCardReference(cardContext, cardId, listId, checklistId)
    }
  }

  private async buildCardContent(cardContext: CardContextType) {
    const dependencyTasks = await Promise.all(
      cardContext.projectTaskEntity.dependsOnTaskIds.map((dependsOnTaskId) => this.projectTaskRepository.findOneById(dependsOnTaskId)),
    )
    if (dependencyTasks.some((t) => t.projectId !== cardContext.projectEntity.id)) throw new Error('Dependência de outro projeto')
    const task = cardContext.projectTaskEntity
    const planRevision = task.isDemandRoot ? await this.planRevisions.findLatestByDemand(task.id) : undefined
    return {
      due: cardContext.projectTaskEntity.dueAt,
      name: buildCardName(cardContext.projectTaskEntity),
      description:
        buildCardDescription(
          cardContext.projectTaskEntity,
          dependencyTasks.map((dependencyTask) => dependencyTask.code),
          planRevision,
        ) +
        '\n\nNOUS-ID ' +
        cardContext.projectTaskEntity.id,
      labelIds: buildCardLabelKeys(cardContext.projectTaskEntity)
        .map((labelKey) => cardContext.trelloIntegration.labelIds[labelKey])
        .filter((labelId): labelId is string => Boolean(labelId)),
    }
  }

  private findListId(cardContext: CardContextType): string | undefined {
    return cardContext.trelloIntegration.listIds[cardContext.projectTaskEntity.status]
  }

  private async createChecklist(projectTaskEntity: ProjectTaskEntity, cardId: string): Promise<string | undefined> {
    if (projectTaskEntity.checklist.length === 0) return undefined
    const linked = projectTaskEntity.externalReferences.trello?.checklistId
    const lists = await this.projectBoard.listChecklists(cardId)
    const nameForList = projectTaskEntity.externalReferences.trello?.adopted ? 'NOUS ' + projectTaskEntity.code : CHECKLIST_NAME
    const matches = lists.filter((list) => (linked ? list.id === linked : list.name === nameForList))
    if (matches.length > 1) throw new Error('Checklist ambíguo')
    const existing = matches[0]
    const checklistId = existing?.id ?? (await this.projectBoard.createChecklist(cardId, nameForList))
    for (const checklistItem of projectTaskEntity.checklist) {
      const name = redactSecretText(checklistItem.text)
      const item = existing?.checkItems.find((i) => i.name === name)
      if (!item) await this.projectBoard.addChecklistItem(checklistId, name, checklistItem.done)
      else if ((item.state === 'complete') !== checklistItem.done) await this.projectBoard.updateChecklistItem(cardId, item.id, checklistItem.done)
    }
    return checklistId
  }

  private async saveCardReference(cardContext: CardContextType, cardId: string, listId?: string, checklistId?: string, syncedVersion?: number): Promise<void> {
    const currentTrelloReference = cardContext.projectTaskEntity.externalReferences.trello
    await this.projectTaskRepository.saveExternalReferences(cardContext.projectTaskEntity.id, {
      trello: {
        ...currentTrelloReference,
        syncedVersion: syncedVersion ?? (listId ? cardContext.projectTaskEntity.version : currentTrelloReference?.syncedVersion),
        boardId: cardContext.trelloIntegration.boardId,
        cardId,
        listId: listId ?? currentTrelloReference?.listId,
        checklistId: checklistId ?? currentTrelloReference?.checklistId,
      },
    })
  }
}

// Uma falha entre o PUT e a gravação do cursor não deve gerar uma segunda movimentação.
function needsCardUpdate(card: BoardCardType, patch: BoardCardUpdateType): boolean {
  const { labelIds, due, ...fields } = patch
  if (labelIds && (labelIds.length !== card.labelIds.length || labelIds.some((id) => !card.labelIds.includes(id)))) return true
  if (due && (!card.due || Date.parse(due) !== Date.parse(card.due))) return true
  return (Object.keys(fields) as (keyof typeof fields)[]).some((key) => fields[key] !== undefined && fields[key] !== card[key])
}
