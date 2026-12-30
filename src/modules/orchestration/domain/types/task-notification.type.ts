import type { TaskOriginEnum } from '../../../tasks/index.js'

export type TaskNotificationType = {
  taskId: string
  origin: TaskOriginEnum
  requesterId?: string
  text: string
  // Aviso de andamento: chega no canal e não entra no histórico, para não tirar da vez a pergunta que o dono ainda vai responder.
  transient?: boolean
}
