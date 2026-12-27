export enum HumanDecisionStatusEnum {
  PENDING = 'pending',
  // Respondida; a execução com a resposta ainda não começou.
  ANSWERED = 'answered',
  // A execução que leva a resposta começou.
  RESUMED = 'resumed',
  // Deixou de valer sem resposta (retomada, nova pergunta ou cancelamento da tarefa).
  SUPERSEDED = 'superseded',
}
