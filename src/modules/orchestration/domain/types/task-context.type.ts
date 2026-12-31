export type ImportTaskContextPropsType = {
  workspacePath: string
  paths: string[]
  // Pastas que a tarefa pode ler além do próprio repositório (outros projetos não profissionais do dono).
  allowedRoots: string[]
}

export type ImportedTaskContextType = {
  imported: { source: string; target: string }[]
  refused: { path: string; reason: string }[]
}

export type ExportTaskDeliverablesPropsType = {
  workspacePath: string
  paths: string[]
  executionTaskId: string
}
