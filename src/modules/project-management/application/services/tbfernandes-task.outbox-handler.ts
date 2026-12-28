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
import { StrategicTaskStatusEnum, type StrategicTaskContentType, type StrategicTaskType } from '../../domain/types/strategic-task.type.js'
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

const PLANNING_STATUSES: readonly ProjectTaskStatusEnum[] = [
  ProjectTaskStatusEnum.BACKLOG,
  ProjectTaskStatusEnum.PLANNING,
  ProjectTaskStatusEnum.AWAITING_APPROVAL,
]
const TITLE_LIMIT = 200
const TAG_LIMIT = 40
const DATE_LENGTH = 10

// Espelha as mesmas tarefas do Trello, uma a uma. Falha aqui não segura o cartão: a outbox tenta de novo até os dois ficarem iguais.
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
    if (PLANNING_STATUSES.includes(projectTaskEntity.status)) return OutboxHandlerOutcomeEnum.SKIPPED
    const projectEntity = await this.projectRepository.findOneById(projectTaskEntity.projectId)
    if (!projectEntity.isActive) return OutboxHandlerOutcomeEnum.SKIPPED
    await this.syncTask(projectEntity, projectTaskEntity)
    return OutboxHandlerOutcomeEnum.DONE
  }

  private async syncTask(projectEntity: ProjectEntity, projectTaskEntity: ProjectTaskEntity): Promise<void> {
    const current = await this.findExistingTask(projectEntity, projectTaskEntity)
    if (!current) {
      // Cancelada antes de existir lá: não cria só para cancelar, como no Trello.
      if (projectTaskEntity.status !== ProjectTaskStatusEnum.CANCELED) await this.createTask(projectEntity, projectTaskEntity)
      return
    }
    await this.strategicTracker.updateTask(current.id, buildTaskContent(projectTaskEntity))
    await this.syncStatus(current, STRATEGIC_STATUS[projectTaskEntity.status])
  }

  // Se a criação funcionou mas a gravação do vínculo falhou, a retentativa acha a tarefa pelo código em vez de duplicar.
  private async findExistingTask(projectEntity: ProjectEntity, projectTaskEntity: ProjectTaskEntity): Promise<StrategicTaskType | undefined> {
    const reference = projectTaskEntity.externalReferences.tbfernandes
    const projectId = reference ? reference.projectId : projectEntity.integrations.tbfernandes?.projectId
    const strategicTasks = await this.strategicTracker.listTasks(projectId)
    if (reference) {
      const linkedTask = strategicTasks.find((strategicTask) => strategicTask.id === reference.taskId)
      if (!linkedTask) throw new Error('Tarefa estratégica fora do projeto associado')
      return linkedTask
    }
    const matches = strategicTasks.filter((strategicTask) => strategicTask.title.startsWith(`[${projectTaskEntity.code}]`))
    if (matches.length > 1) throw new Error('Código estratégico ambíguo')
    const [match] = matches
    if (!match) return undefined
    if (match.title !== buildTaskTitle(projectTaskEntity)) throw new Error('Conflito de código estratégico')
    await this.projectTaskRepository.saveExternalReferences(projectTaskEntity.id, { tbfernandes: { taskId: match.id, projectId } })
    return match
  }

  // O tbfernandes recusa concluir direto do bloqueio.
  private async syncStatus(current: StrategicTaskType, desired: StrategicTaskStatusEnum): Promise<void> {
    if (current.status === desired) return
    if (current.status === StrategicTaskStatusEnum.BLOCKED && desired === StrategicTaskStatusEnum.DONE)
      await this.strategicTracker.changeTaskStatus(current.id, StrategicTaskStatusEnum.IN_PROGRESS)
    await this.strategicTracker.changeTaskStatus(current.id, desired)
  }

  private async createTask(projectEntity: ProjectEntity, projectTaskEntity: ProjectTaskEntity): Promise<void> {
    const integration = projectEntity.integrations.tbfernandes
    const strategicTask = await this.strategicTracker.createTask({
      ...buildTaskContent(projectTaskEntity),
      projectId: integration?.projectId,
      goalId: integration?.goalId,
      status: STRATEGIC_STATUS[projectTaskEntity.status],
      tag: projectEntity.slug.slice(0, TAG_LIMIT),
    })
    await this.projectTaskRepository.saveExternalReferences(projectTaskEntity.id, {
      tbfernandes: { taskId: strategicTask.id, projectId: integration?.projectId },
    })
  }
}

function buildTaskTitle(projectTaskEntity: ProjectTaskEntity): string {
  return buildCardName(projectTaskEntity).slice(0, TITLE_LIMIT)
}

function buildTaskContent(projectTaskEntity: ProjectTaskEntity): StrategicTaskContentType {
  const sensitive = projectTaskEntity.operation?.sensitive
  return {
    title: buildTaskTitle(projectTaskEntity),
    description: sensitive
      ? 'Escopo restrito ao NOUS.'
      : redactSecretText([projectTaskEntity.objective, projectTaskEntity.description].filter(Boolean).join('\n\n')).slice(0, 5_000),
    doneCriteria: sensitive ? undefined : redactSecretText(projectTaskEntity.acceptanceCriteria.join('; ')).slice(0, 1_000) || undefined,
    priority: STRATEGIC_PRIORITY[projectTaskEntity.priority],
    dueDate: projectTaskEntity.dueAt?.slice(0, DATE_LENGTH),
    checklistItems: projectTaskEntity.checklist.map((checklistItem) => ({
      title: redactSecretText(checklistItem.text).slice(0, TITLE_LIMIT),
      done: checklistItem.done,
    })),
  }
}
