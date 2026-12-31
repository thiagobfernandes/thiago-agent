import type { DevWorkspaceType } from '../types/dev-workspace.type.js'

export abstract class DevWorkspacePort {
  abstract exists(directory: string): Promise<boolean>
  abstract prepare(repositoryPath: string, sessionCode: string): Promise<DevWorkspaceType>
  abstract countUncommittedFiles(directory: string): Promise<number>
}
