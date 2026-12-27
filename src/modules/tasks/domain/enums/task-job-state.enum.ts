export enum TaskJobStateEnum {
  ACTIVE = 'active',
  // Na fila, agendado ou esperando nova tentativa.
  WAITING = 'waiting',
  // Terminou ou falhou: ocupa o id, mas não vai rodar de novo sozinho.
  FINISHED = 'finished',
  MISSING = 'missing',
}
