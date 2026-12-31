import type { ExportTaskDeliverablesPropsType, ImportTaskContextPropsType, ImportedTaskContextType } from '../types/task-context.type.js'

export abstract class TaskContextPort {
  abstract importPaths(importTaskContextProps: ImportTaskContextPropsType): Promise<ImportedTaskContextType>
  // Copia a peça final da pasta da tarefa para a pasta de envio do WhatsApp. Devolve os caminhos de envio; o que não serve fica de fora.
  abstract exportDeliverables(exportTaskDeliverablesProps: ExportTaskDeliverablesPropsType): Promise<string[]>
}
