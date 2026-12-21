// A task continua RUNNING e a fila a executa de novo depois do intervalo, retomando pelo diário de etapas.
export class TaskRetryScheduledError extends Error {
  constructor(readonly delayMs: number) {
    super('Nova tentativa automática agendada')
  }
}
