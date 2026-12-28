export type TaskExternalReferencesType = {
  trello?: { boardId: string; cardId: string; listId?: string; checklistId?: string; adopted?: boolean; syncedVersion?: number }
  slack?: { channelId: string; threadTs: string }
  // projectId: onde a tarefa foi criada (vazio = sem projeto). Vincular o projeto depois não perde a tarefa.
  tbfernandes?: { taskId: string; projectId?: string }
  // Item do roadmap (documento .md do projeto) que originou a tarefa: o Atlas marca o item quando ela termina.
  roadmap?: { path: string; phase: string; item: string }
}
