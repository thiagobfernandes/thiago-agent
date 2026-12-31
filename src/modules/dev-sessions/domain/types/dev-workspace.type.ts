export type DevWorkspaceType = {
  path: string
  branch?: string
  // Arquivos com mudança não commitada na pasta principal: não entram na worktree.
  uncommittedFiles: number
}
