import { Injectable, OnModuleInit } from '@nestjs/common'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { OutboxHandlerOutcomeEnum, OutboxHandlerRegistry, OutboxMessageEntity } from '../../../../shared/outbox/index.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectIntegrationTargetEnum } from '../../domain/enums/project-integration-target.enum.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectTaskStatusEnum } from '../../domain/enums/project-task-status.enum.js'
import { ProjectRepositoryPort } from '../../domain/ports/project.repository.port.js'
import { ProjectTaskRepositoryPort } from '../../domain/ports/project-task.repository.port.js'
import { StrategicTrackerPort } from '../../domain/ports/strategic-tracker.port.js'
import { StrategicTaskStatusEnum } from '../../domain/types/strategic-task.type.js'
import { buildCardName } from './project-card.builder.js'

const STRATEGIC_STATUS: Record<ProjectTaskStatusEnum, StrategicTaskStatusEnum> = {
  [ProjectTaskStatusEnum.BACKLOG]: StrategicTaskStatusEnum.BACKLOG,
  [ProjectTaskStatusEnum.PLANNING]: StrategicTaskStatusEnum.BACKLOG,
  [ProjectTaskStatusEnum.AWAITING_APPROVAL]: StrategicTaskStatusEnum.BACKLOG,
  [ProjectTaskStatusEnum.TODO]: StrategicTaskStatusEnum.TODO,
  [ProjectTaskStatusEnum.IN_DEVELOPMENT]: StrategicTaskStatusEnum.IN_PROGRESS,
  [ProjectTaskStatusEnum.IN_REVIEW]: StrategicTaskStatusEnum.IN_PROGRESS,
  [ProjectTaskStatusEnum.DOCUMENTATION]: StrategicTaskStatusEnum.IN_PROGRESS,
  [ProjectTaskStatusEnum.BLOCKED]: StrategicTaskStatusEnum.BLOCKED,
  [ProjectTaskStatusEnum.DONE]: StrategicTaskStatusEnum.DONE,
  [ProjectTaskStatusEnum.CANCELED]: StrategicTaskStatusEnum.CANCELED,
}

const STRATEGIC_PRIORITY: Record<ProjectPriorityEnum, 'low' | 'normal' | 'high' | 'urgent'> = {
  [ProjectPriorityEnum.CRITICAL]: 'urgent',
  [ProjectPriorityEnum.HIGH]: 'high',
  [ProjectPriorityEnum.MEDIUM]: 'normal',
  [ProjectPriorityEnum.LOW]: 'low',
}

// Só a tarefa principal de cada demanda vai para o tbfernandes: lá fica o progresso estratégico, não o detalhe técnico.
@Injectable()
export class TbfernandesTaskOutboxHandler implements OnModuleInit {
  constructor(
    private readonly outboxHandlerRegistry: OutboxHandlerRegistry,
    private readonly strategicTracker: StrategicTrackerPort,
    private readonly projectRepository: ProjectRepositoryPort,
    private readonly projectTaskRepository: ProjectTaskRepositoryPort,
  ) {}

  onModuleInit(): void {
    this.outboxHandlerRegistry.register(ProjectIntegrationTargetEnum.TBFERNANDES, (outboxMessageEntity) => this.handle(outboxMessageEntity))
  }

  private async handle(outboxMessageEntity: OutboxMessageEntity): Promise<OutboxHandlerOutcomeEnum> {
    if (!this.strategicTracker.isEnabled()) return OutboxHandlerOutcomeEnum.SKIPPED
    const projectTaskEntity = await this.projectTaskRepository.findOneById(String(outboxMessageEntity.payload.projectTaskId))
    if (
      !projectTaskEntity.isDemandRoot ||
      [ProjectTaskStatusEnum.BACKLOG, ProjectTaskStatusEnum.PLANNING, ProjectTaskStatusEnum.AWAITING_APPROVAL].includes(projectTaskEntity.status)
    )
      return OutboxHandlerOutcomeEnum.SKIPPED
    const projectEntity = await this.projectRepository.findOneById(projectTaskEntity.projectId)
    if (!projectEntity.isActive || !projectEntity.integrations.tbfernandes?.projectId) return OutboxHandlerOutcomeEnum.SKIPPED
    const demand = await this.projectTaskRepository.findManyByDemand(projectTaskEntity.id)
    if (demand.some((t) => t.projectId !== projectEntity.id)) throw new Error('Projeto divergente')
    const status = demand.some((t) => t.status === ProjectTaskStatusEnum.BLOCKED)
      ? ProjectTaskStatusEnum.BLOCKED
      : projectTaskEntity.status === ProjectTaskStatusEnum.DONE && demand.some((t) => !t.isClosed)
        ? ProjectTaskStatusEnum.IN_DEVELOPMENT
        : projectTaskEntity.status
    await this.syncTask(projectEntity, ProjectTaskEntity.restore({ ...projectTaskEntity.toProps(), status }))
    return OutboxHandlerOutcomeEnum.DONE
  }

  private async syncTask(projectEntity: ProjectEntity, projectTaskEntity: ProjectTaskEntity): Promise<void> {
    const linked = projectTaskEntity.externalReferences.tbfernandes?.taskId
    const tasks = await this.strategicTracker.listTasks(String(projectEntity.integrations.tbfernandes?.projectId))
    const matches = tasks.filter((item) => (linked ? item.id === linked : item.title.startsWith(`[${projectTaskEntity.code}]`)))
    if (matches.length > 1) throw new Error('Código estratégico ambíguo')
    const current = matches[0]
    if (!current) {
      if (linked) throw new Error('Tarefa estratégica fora do projeto associado')
      await this.createTask(projectEntity, projectTaskEntity)
      return
    }
    if (!linked) {
      if (current.title !== buildCardName(projectTaskEntity).slice(0, 200)) throw new Error('Conflito de código estratégico')
      await this.projectTaskRepository.saveExternalReferences(projectTaskEntity.id, { tbfernandes: { taskId: current.id } })
    }
    const desired = STRATEGIC_STATUS[projectTaskEntity.status]
    if (current.status === desired) return
    if (current.status === StrategicTaskStatusEnum.BLOCKED && desired === StrategicTaskStatusEnum.DONE)
      await this.strategicTracker.changeTaskStatus(current.id, StrategicTaskStatusEnum.IN_PROGRESS)
    await this.strategicTracker.changeTaskStatus(current.id, desired)
  }

  private async createTask(projectEntity: ProjectEntity, projectTaskEntity: ProjectTaskEntity): Promise<void> {
    const tbfernandesIntegration = projectEntity.integrations.tbfernandes
    const strategicTask = await this.strategicTracker.createTask({
      projectId: String(tbfernandesIntegration?.projectId),
      goalId: tbfernandesIntegration?.goalId,
      title: buildCardName(projectTaskEntity).slice(0, 200),
      description: projectTaskEntity.operation?.sensitive
        ? 'Escopo restrito ao NOUS.'
        : redactSecretText([projectTaskEntity.objective, projectTaskEntity.description].filter(Boolean).join('\n\n')).slice(0, 5_000),
      doneCriteria: projectTaskEntity.operation?.sensitive
        ? undefined
        : redactSecretText(projectTaskEntity.acceptanceCriteria.join('; ')).slice(0, 1_000) || undefined,
      status: STRATEGIC_STATUS[projectTaskEntity.status],
      priority: STRATEGIC_PRIORITY[projectTaskEntity.priority],
      checklistItems: projectTaskEntity.checklist.map((checklistItem) => ({
        title: redactSecretText(checklistItem.text).slice(0, 200),
        done: checklistItem.done,
      })),
    })
    await this.projectTaskRepository.saveExternalReferences(projectTaskEntity.id, { tbfernandes: { taskId: strategicTask.id } })
  }
}
