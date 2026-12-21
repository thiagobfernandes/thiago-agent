export type BoardWorkspaceType = { id: string; name: string }
export type BoardType = { id: string; name: string; closed: boolean }
export type BoardListType = { id: string; name: string; closed: boolean }
export type BoardLabelType = { id: string; name: string; color?: string }
export type BoardCardType = {
  id: string
  name: string
  listId: string
  labelIds: string[]
  closed: boolean
  description?: string
  due?: string
  dueComplete?: boolean
}
export type BoardChecklistType = { id: string; name: string; checkItems: { id: string; name: string; state: 'complete' | 'incomplete' }[] }
export type BoardActionType = { id: string; type: string; date: string; cardId?: string; listAfterId?: string; text?: string }
export type BoardMemberType = { id: string; username: string; fullName?: string }

export type BoardCardInputType = {
  listId: string
  name: string
  description: string
  labelIds: string[]
  due?: string
}

export type BoardCardUpdateType = Partial<Omit<BoardCardInputType, 'listId'>> & { listId?: string; closed?: boolean; dueComplete?: boolean }
