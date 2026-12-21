import { Injectable } from '@nestjs/common'
import { ProjectBoardPort } from '../../domain/ports/project-board.port.js'
import type {
  BoardActionType,
  BoardChecklistType,
  BoardCardInputType,
  BoardCardType,
  BoardCardUpdateType,
  BoardLabelType,
  BoardListType,
  BoardMemberType,
  BoardType,
  BoardWorkspaceType,
} from '../../domain/types/project-board.type.js'

@Injectable()
export class InMemoryProjectBoardAdapter extends ProjectBoardPort {
  private readonly workspaces = new Map<string, BoardWorkspaceType>([['local', { id: 'local', name: 'NOUS' }]])
  private readonly boards = new Map<string, BoardType & { workspaceId: string }>()
  private readonly lists = new Map<string, BoardListType & { boardId: string; position: number }>()
  private readonly labels = new Map<string, BoardLabelType & { boardId: string }>()
  private readonly cards = new Map<string, BoardCardType & { description: string; due?: string }>()
  private readonly actions: BoardActionType[] = []
  private readonly checklists = new Map<string, BoardChecklistType & { cardId: string }>()
  private nextId = 1

  isEnabled(): boolean {
    return true
  }

  findWorkspaceId(): string | undefined {
    return [...this.workspaces.keys()][0]
  }

  async listWorkspaces(): Promise<BoardWorkspaceType[]> {
    return structuredClone([...this.workspaces.values()])
  }

  async listBoards(workspaceId: string): Promise<BoardType[]> {
    return structuredClone(
      [...this.boards.values()].filter((board) => board.workspaceId === workspaceId).map(({ workspaceId: _workspaceId, ...board }) => board),
    )
  }

  async createBoard(workspaceId: string, name: string): Promise<BoardType> {
    const board = { id: this.id(), name, closed: false, workspaceId }
    this.boards.set(board.id, board)
    return { id: board.id, name: board.name, closed: board.closed }
  }

  async listLists(boardId: string): Promise<BoardListType[]> {
    return structuredClone(
      [...this.lists.values()]
        .filter((list) => list.boardId === boardId)
        .sort((left, right) => left.position - right.position)
        .map(({ boardId: _boardId, position: _position, ...list }) => list),
    )
  }

  async createList(boardId: string, name: string, position: number): Promise<BoardListType> {
    const list = { id: this.id(), name, closed: false, boardId, position }
    this.lists.set(list.id, list)
    return { id: list.id, name, closed: false }
  }

  async listLabels(boardId: string): Promise<BoardLabelType[]> {
    return structuredClone([...this.labels.values()].filter((label) => label.boardId === boardId).map(({ boardId: _boardId, ...label }) => label))
  }

  async createLabel(boardId: string, name: string, color: string): Promise<BoardLabelType> {
    const label = { id: this.id(), name, color, boardId }
    this.labels.set(label.id, label)
    return { id: label.id, name, color }
  }

  async listCards(boardId: string): Promise<BoardCardType[]> {
    const boardListIds = new Set([...this.lists.values()].filter((list) => list.boardId === boardId).map((list) => list.id))
    return structuredClone([...this.cards.values()].filter((card) => boardListIds.has(card.listId)).map(toCard))
  }

  async createCard(input: BoardCardInputType): Promise<BoardCardType> {
    const card = {
      id: this.id(),
      name: input.name,
      listId: input.listId,
      labelIds: [...input.labelIds],
      closed: false,
      description: input.description,
      due: input.due,
    }
    this.cards.set(card.id, card)
    this.recordAction('createCard', card.id)
    return toCard(card)
  }

  async updateCard(cardId: string, update: BoardCardUpdateType): Promise<void> {
    const card = this.requireCard(cardId)
    Object.assign(card, {
      ...(update.name === undefined ? {} : { name: update.name }),
      ...(update.description === undefined ? {} : { description: update.description }),
      ...(update.labelIds === undefined ? {} : { labelIds: [...update.labelIds] }),
      ...(update.listId === undefined ? {} : { listId: update.listId }),
      ...(update.dueComplete === undefined ? {} : { dueComplete: update.dueComplete }),
      ...(update.due === undefined ? {} : { due: update.due }),
      ...(update.closed === undefined ? {} : { closed: update.closed }),
    })
    this.recordAction('updateCard', cardId)
  }

  async addLabelToCard(cardId: string, labelId: string): Promise<void> {
    const card = this.requireCard(cardId)
    if (!card.labelIds.includes(labelId)) card.labelIds.push(labelId)
  }

  async listChecklists(cardId: string): Promise<BoardChecklistType[]> {
    return structuredClone([...this.checklists.values()].filter((c) => c.cardId === cardId))
  }
  async updateChecklistItem(cardId: string, itemId: string, checked: boolean): Promise<void> {
    const item = [...this.checklists.values()]
      .filter((c) => c.cardId === cardId)
      .flatMap((c) => c.checkItems)
      .find((i) => i.id === itemId)
    if (!item) throw new Error('Unknown check item')
    item.state = checked ? 'complete' : 'incomplete'
  }
  async createChecklist(cardId: string, name: string): Promise<string> {
    this.requireCard(cardId)
    const id = this.id()
    this.checklists.set(id, { id, name, cardId, checkItems: [] })
    return id
  }

  async addChecklistItem(checklistId: string, name: string, checked: boolean): Promise<void> {
    const list = this.checklists.get(checklistId)
    if (!list) throw new Error('Unknown checklist')
    list.checkItems.push({ id: this.id(), name, state: checked ? 'complete' : 'incomplete' })
  }

  async addComment(cardId: string, text: string): Promise<void> {
    this.requireCard(cardId)
    this.actions.unshift({ id: this.id(), type: 'commentCard', date: new Date().toISOString(), cardId, text })
  }

  async listBoardActions(boardId: string, since?: Date): Promise<BoardActionType[]> {
    const cardIds = new Set((await this.listCards(boardId)).map((card) => card.id))
    return structuredClone(this.actions.filter((action) => action.cardId && cardIds.has(action.cardId) && (!since || new Date(action.date) >= since)))
  }

  async listBoardMembers(_boardId: string): Promise<BoardMemberType[]> {
    return []
  }

  private id(): string {
    return `memory-${this.nextId++}`
  }

  private requireCard(cardId: string): BoardCardType & { description: string; due?: string } {
    const card = this.cards.get(cardId)
    if (!card) throw new Error(`Card ${cardId} not found`)
    return card
  }

  private recordAction(type: string, cardId: string): void {
    const card = this.requireCard(cardId)
    this.actions.unshift({ id: this.id(), type, date: new Date().toISOString(), cardId, listAfterId: card.listId })
  }
}

function toCard(card: BoardCardType & { description: string; due?: string }): BoardCardType {
  return {
    id: card.id,
    name: card.name,
    description: card.description,
    due: card.due,
    dueComplete: card.dueComplete,
    listId: card.listId,
    labelIds: [...card.labelIds],
    closed: card.closed,
  }
}
