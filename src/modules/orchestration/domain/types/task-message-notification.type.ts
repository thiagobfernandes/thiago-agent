import type { TaskOriginEnum } from '../../../tasks/index.js'

// Texto que vai para recipientPhone a pedido do dono; a autorização do destino fica no módulo whatsapp.
export type TaskMessageNotificationType = {
  taskId: string
  origin: TaskOriginEnum
  requesterId?: string
  recipientPhone: string
  text: string
}
