import type { TaskOriginEnum } from '../../../tasks/index.js'

export type TaskDocumentNotificationType = {
  taskId: string
  origin: TaskOriginEnum
  requesterId?: string
  filePath: string
  fileName: string
  caption?: string
  // Outro contato que recebe o PDF a pedido do dono; sem ele, o PDF vai para o requesterId.
  recipientPhone?: string
}
