// Repositórios que o dono retirou durante uma execução ("não altere o front"). O hook de acesso consulta a cada chamada de
// ferramenta, então vale já para o próximo efeito, sem esperar a etapa acabar. É memória do processo (instância única no
// pm2); a demanda guarda a mesma restrição e a política a recarrega quando a execução retoma depois de reiniciar.
export class ExecutionRestrictionRegistry {
  private static readonly withdrawnByExecution = new Map<string, Set<string>>()

  static withdraw(executionTaskId: string, repositories: string[]): void {
    const withdrawn = this.withdrawnByExecution.get(executionTaskId) ?? new Set<string>()
    for (const repository of repositories) withdrawn.add(repository)
    this.withdrawnByExecution.set(executionTaskId, withdrawn)
  }

  static findWithdrawn(executionTaskId: string | undefined): string[] {
    if (!executionTaskId) return []
    return [...(this.withdrawnByExecution.get(executionTaskId) ?? [])]
  }

  static clear(executionTaskId: string): void {
    this.withdrawnByExecution.delete(executionTaskId)
  }
}
