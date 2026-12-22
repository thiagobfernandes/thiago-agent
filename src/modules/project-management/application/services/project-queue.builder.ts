import type { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectTaskStatusEnum as Status } from '../../domain/enums/project-task-status.enum.js'

export type ProjectQueueType = { holder?: ProjectTaskEntity; next?: ProjectTaskEntity }

// Fila por projeto: só uma tarefa do projeto anda por vez. Quem já tem execução e não terminou (na fila, rodando ou parada)
// segura a fila, para a próxima não rodar sobre trabalho pela metade; o dono responde, retoma ou cancela para liberar.
// A próxima é a primeira pronta (aprovada, sem execução, dependências concluídas) na ordem de aprovação e, na demanda, do código.
export function buildProjectQueue(tasks: ProjectTaskEntity[]): ProjectQueueType {
  const holder = tasks.filter(isHoldingQueue).sort(compareQueueOrder)[0]
  if (holder) return { holder }
  const done = new Set(tasks.filter((task) => task.status === Status.DONE).map((task) => task.id))
  return { next: tasks.filter((task) => isReady(task, done)).sort(compareQueueOrder)[0] }
}

function isHoldingQueue(task: ProjectTaskEntity): boolean {
  return !task.isClosed && task.executionTaskIds.length > 0
}

function isReady(task: ProjectTaskEntity, done: Set<string>): boolean {
  return (
    task.status === Status.TODO &&
    !task.executionTaskIds.length &&
    Boolean(task.operation?.approval) &&
    task.dependsOnTaskIds.every((dependsOnTaskId) => done.has(dependsOnTaskId))
  )
}

function compareQueueOrder(first: ProjectTaskEntity, second: ProjectTaskEntity): number {
  const byApproval = (first.operation?.approval?.at ?? '').localeCompare(second.operation?.approval?.at ?? '')
  return byApproval || extractTaskNumber(first.code) - extractTaskNumber(second.code)
}

function extractTaskNumber(code: string): number {
  return Number(code.split('-').at(-1)) || 0
}
