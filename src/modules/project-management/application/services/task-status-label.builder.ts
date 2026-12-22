import { ProjectTaskStatusEnum as Status } from '../../domain/enums/project-task-status.enum.js'

// Estado em português para mensagens ao dono e ao James: o valor do enum ("in_development") é detalhe de armazenamento.
const TASK_STATUS_LABELS: Record<Status, string> = {
  [Status.BACKLOG]: 'no backlog',
  [Status.PLANNING]: 'em planejamento',
  [Status.AWAITING_APPROVAL]: 'esperando aprovação',
  [Status.TODO]: 'aprovada, na fila',
  [Status.IN_DEVELOPMENT]: 'em desenvolvimento',
  [Status.IN_REVIEW]: 'em revisão',
  [Status.DOCUMENTATION]: 'em documentação',
  [Status.BLOCKED]: 'parada',
  [Status.DONE]: 'concluída',
  [Status.CANCELED]: 'cancelada',
}

export function describeTaskStatus(status: Status): string {
  return TASK_STATUS_LABELS[status]
}
