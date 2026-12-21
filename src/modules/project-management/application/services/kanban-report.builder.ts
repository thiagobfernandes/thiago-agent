import { PROJECT_BOARD_LISTS } from '../../domain/constants/project-board-layout.constant.js'
import type { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import type { TaskActivityEntity } from '../../domain/entities/task-activity.entity.js'
import { ProjectTaskStatusEnum as Status } from '../../domain/enums/project-task-status.enum.js'

// A primeira saída no período fornece a coluna de origem. Sem saídas vale o estado atual.
export function kanbanReport(tasks: ProjectTaskEntity[], activities: TaskActivityEntity[], since: Date, now: Date): string {
  const cursor = new Map(tasks.map((t) => [t.id, Math.max(since.getTime(), t.createdAt.getTime())]))
  const totals = new Map<Status, number>()
  function accumulate(id: string, status: Status, end: number) {
    const start = cursor.get(id)
    if (start === undefined || end < start || end > now.getTime()) return
    cursor.set(id, end)
    if (status !== Status.DONE && status !== Status.CANCELED && end > start) totals.set(status, (totals.get(status) ?? 0) + end - start)
  }
  for (const event of [...activities].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const { fromStatus, toStatus } = event.toProps()
    if (fromStatus && toStatus) accumulate(event.projectTaskId, fromStatus, event.createdAt.getTime())
  }
  for (const task of tasks) accumulate(task.id, task.status, now.getTime())
  const lines = PROJECT_BOARD_LISTS.filter((l) => totals.has(l.status)).map((l) => l.name + ' · ' + ((totals.get(l.status) ?? 0) / 3600000).toFixed(2) + ' h')
  return ['Tempo acumulado por coluna no NOUS', ...(lines.length ? lines : ['Sem tempo registrado no período.'])].join('\n')
}
