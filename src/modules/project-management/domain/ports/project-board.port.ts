import {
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
} from '../types/project-board.type.js'

// Contrato independente do fornecedor: Trello hoje, outro quadro Kanban amanhã.
export abstract class ProjectBoardPort {
  abstract isEnabled(): boolean
  abstract findWorkspaceId(): string | undefined
  abstract listWorkspaces(): Promise<BoardWorkspaceType[]>
  abstract listBoards(workspaceId: string): Promise<BoardType[]>
  abstract createBoard(workspaceId: string, name: string): Promise<BoardType>
  abstract listLists(boardId: string): Promise<BoardListType[]>
  abstract createList(boardId: string, name: string, position: number): Promise<BoardListType>
  abstract listLabels(boardId: string): Promise<BoardLabelType[]>
  abstract createLabel(boardId: string, name: string, color: string): Promise<BoardLabelType>
  abstract listCards(boardId: string): Promise<BoardCardType[]>
  abstract createCard(boardCardInput: BoardCardInputType): Promise<BoardCardType>
  abstract updateCard(cardId: string, boardCardUpdate: BoardCardUpdateType): Promise<void>
  abstract addLabelToCard(cardId: string, labelId: string): Promise<void>
  abstract listChecklists(cardId: string): Promise<BoardChecklistType[]>
  abstract updateChecklistItem(cardId: string, itemId: string, checked: boolean): Promise<void>
  abstract createChecklist(cardId: string, name: string): Promise<string>
  abstract addChecklistItem(checklistId: string, name: string, checked: boolean): Promise<void>
  abstract addComment(cardId: string, text: string): Promise<void>
  abstract listBoardActions(boardId: string, since?: Date): Promise<BoardActionType[]>
  abstract listBoardMembers(boardId: string): Promise<BoardMemberType[]>
}
