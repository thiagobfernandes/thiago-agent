// Limite de uso do provedor (Claude ou Codex). Não é falha da tarefa: ela pausa e retoma quando o limite libera.
export class AgentUsageLimitError extends Error {
  constructor(readonly resetsAt?: Date) {
    super('Agent usage limit reached')
  }
}
