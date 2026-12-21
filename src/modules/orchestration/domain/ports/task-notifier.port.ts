import type { TaskDocumentNotificationType } from '../types/task-document-notification.type.js'
import type { TaskMessageNotificationType } from '../types/task-message-notification.type.js'
import type { TaskNotificationType } from '../types/task-notification.type.js'

export abstract class TaskNotifierPort {
  abstract notify(taskNotification: TaskNotificationType): Promise<void>
  abstract notifyDocument(taskDocumentNotification: TaskDocumentNotificationType): Promise<void>
  abstract notifyMessage(taskMessageNotification: TaskMessageNotificationType): Promise<void>
}
