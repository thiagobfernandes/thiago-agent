export abstract class UnitOfWorkPort {
  abstract run<Result>(work: () => Promise<Result>): Promise<Result>

  /**
   * Agenda um efeito externo (fila, mensagem, evento) para depois do commit. Não roda se houver rollback.
   * Fora de uma transação, roda imediatamente.
   */
  abstract afterCommit(callback: () => Promise<void> | void): Promise<void>
}
