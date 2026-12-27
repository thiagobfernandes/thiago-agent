export enum ExecutionConditionEnum {
  NOT_STARTED = 'not_started',
  WAITING_APPROVAL = 'waiting_approval',
  WAITING_HUMAN = 'waiting_human',
  WAITING_CARD = 'waiting_card',
  WAITING_QUEUE = 'waiting_queue',
  // Nova tentativa agendada ou pausa por limite de uso.
  PAUSED = 'paused',
  STARTING = 'starting',
  WORKING = 'working',
  NO_PROGRESS = 'no_progress',
  // Deveria estar na fila ou rodando e não há job para isso.
  ORPHAN = 'orphan',
  // Resposta antiga cortada: continuar executaria uma decisão incompleta.
  ANSWER_INCOMPLETE = 'answer_incomplete',
  // Tarefa em andamento com a execução já encerrada.
  INCONSISTENT = 'inconsistent',
  FINISHED = 'finished',
}
