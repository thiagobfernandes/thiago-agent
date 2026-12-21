import { OutboxService } from '../../../../shared/outbox/index.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { ProjectManagementEnvironmentSchema } from '../../infrastructure/project-management-environment.schema.js'
import { Injectable } from '@nestjs/common'
import { z } from 'zod'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { ProjectRepositoryPort } from '../../domain/ports/project.repository.port.js'
import { ProjectTaskRepositoryPort } from '../../domain/ports/project-task.repository.port.js'
import { TaskActivityRepositoryPort } from '../../domain/ports/task-activity.repository.port.js'
import { TaskActivityTypeEnum } from '../../domain/enums/task-activity-type.enum.js'
import { TaskActivityEntity } from '../../domain/entities/task-activity.entity.js'

const id = z.string().min(1).max(100)
const eventSchema = z.object({
  model: z.object({ id }),
  action: z.object({
    id,
    type: z.enum(['createCard', 'updateCard', 'commentCard', 'updateCheckItemState']),
    date: z.iso.datetime(),
    data: z.object({ list: z.object({ id }).optional(), card: z.object({ id }), board: z.object({ id }).optional() }),
  }),
})

@Injectable()
export class TrelloEventService {
  private readonly config = createEnvironment(ProjectManagementEnvironmentSchema)
  constructor(
    private readonly unit: UnitOfWorkPort,
    private readonly projects: ProjectRepositoryPort,
    private readonly tasks: ProjectTaskRepositoryPort,
    private readonly activities: TaskActivityRepositoryPort,
    private readonly outbox: OutboxService,
  ) {}
  async receive(body: unknown) {
    const event = eventSchema.safeParse(body)
    if (!event.success) return
    const { model, action } = event.data
    if (action.data.board && action.data.board.id !== model.id) return
    const project = (await this.projects.findAllActive()).find((p) => p.integrations.trello?.boardId === model.id)
    if (!project) return
    await this.unit.run(async () => {
      const cardId = action.data.card.id
      if (!(await this.activities.recordEvent('trello:' + action.id, project.id, action.type, cardId, new Date(action.date)))) return
      const task = await this.tasks.findOneByTrelloCardId(cardId)
      if (
        !task &&
        this.config.PROJECT_MANAGEMENT_ENABLED &&
        this.config.AGENT_PROJECT_MANAGER_ENABLED &&
        this.config.TRELLO_BACKLOG_ALERTS_ENABLED &&
        action.type === 'createCard' &&
        action.data.list &&
        action.data.list.id === project.integrations.trello?.listIds.backlog &&
        /^[a-z0-9-]+$/i.test(cardId)
      ) {
        await this.outbox.enqueue({
          target: 'owner',
          operation: 'message',
          idempotencyKey: 'trello-inbox:' + cardId,
          payload: { text: 'Novo cartão no Backlog de ' + project.name + '. Para ver o plano, envie “Atlas importar ' + project.slug + ' ' + cardId + '”.' },
        })
      }
      if (task?.projectId !== project.id || task.externalReferences.trello?.boardId !== model.id) return
      await this.activities.save(
        TaskActivityEntity.create({
          projectId: project.id,
          projectTaskId: task.id,
          type: TaskActivityTypeEnum.EXTERNAL_UPDATE,
          actor: 'trello',
          summary: 'Atividade externa — ' + action.type,
        }),
      )
    })
  }
}
