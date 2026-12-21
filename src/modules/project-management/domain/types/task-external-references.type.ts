export type TaskExternalReferencesType = {
  trello?: { boardId: string; cardId: string; listId?: string; checklistId?: string; adopted?: boolean; syncedVersion?: number }
  slack?: { channelId: string; threadTs: string }
  tbfernandes?: { taskId: string }
}
