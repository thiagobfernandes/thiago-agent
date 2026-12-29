export abstract class MachineWorkspacePort {
  // O worktree usa o node_modules do repositório principal por link. Instalar por cima mexeria nas dependências do app que está rodando.
  abstract detachSharedDependencies(workspacePath: string): Promise<void>
}
