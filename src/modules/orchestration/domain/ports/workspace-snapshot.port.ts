// Impressão digital do conteúdo de arquivos do workspace, para saber se mudaram entre o plano e a implementação.
export abstract class WorkspaceSnapshotPort {
  // Caminho relativo → hash do conteúdo. Arquivo inexistente, fora do workspace, protegido ou grande demais fica de fora.
  abstract fingerprint(workspacePath: string, relativePaths: string[]): Promise<Record<string, string>>
}
