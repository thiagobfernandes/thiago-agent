import type { ImportTaskContextPropsType, ImportedTaskContextType } from '../types/task-context.type.js'

export abstract class TaskContextPort {
  abstract importPaths(importTaskContextProps: ImportTaskContextPropsType): Promise<ImportedTaskContextType>
}
