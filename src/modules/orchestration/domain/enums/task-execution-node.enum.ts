// Nomes dos nós do grafo de execução. Entram na chave do diário da retomada (workflow_steps): renomear quebra a retomada
// das tarefas em andamento.
export enum TaskExecutionNodeEnum {
  SUPERVISOR = 'supervisor',
  DEVELOPER = 'developer',
  REVIEWER = 'reviewer',
  DOCUMENTATION = 'documentation',
  FINALIZER = 'finalizer',
  LEARNING_PATH_ARCHITECT = 'learning_path_architect',
}
