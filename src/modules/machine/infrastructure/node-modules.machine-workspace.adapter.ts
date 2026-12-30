import { lstat, unlink } from 'node:fs/promises'
import path from 'node:path'
import { Injectable } from '@nestjs/common'
import { MachineWorkspacePort } from '../domain/ports/machine-workspace.port.js'

const SHARED_DEPENDENCY_DIRECTORY = 'node_modules'

@Injectable()
export class NodeModulesMachineWorkspaceAdapter extends MachineWorkspacePort {
  // unlink só remove o link; a pasta do repositório principal continua intacta.
  async detachSharedDependencies(workspacePath: string): Promise<void> {
    const dependencyPath = path.join(workspacePath, SHARED_DEPENDENCY_DIRECTORY)
    const stats = await lstat(dependencyPath).catch(() => undefined)
    if (stats?.isSymbolicLink()) await unlink(dependencyPath)
  }
}
