import { Injectable, Logger } from '@nestjs/common'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { OutboxService, type OutboxMessageEntity } from '../../../../shared/outbox/index.js'
import { SendAgentMessageUseCase } from '../../../agent-communication/index.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { TaskActivityEntity } from '../../domain/entities/task-activity.entity.js'
import { ProjectIntegrationTargetEnum } from '../../domain/enums/project-integration-target.enum.js'
import { ProjectTaskStatusEnum } from '../../domain/enums/project-task-status.enum.js'
import { TaskActivityTypeEnum } from '../../domain/enums/task-activity-type.enum.js'
import { ProjectTaskRepositoryPort } from '../../domain/ports/project-task.repository.port.js'
import { TaskActivityRepositoryPort } from '../../domain/ports/task-activity.repository.port.js'
import { PlanRevisionRepositoryPort } from '../../domain/ports/plan-revision.repository.port.js'
import type { CreatePlanRevisionType, PlanApprovalMethodType, PlanRevisionType } from '../../domain/types/plan-revision.type.js'
import { StageMessageType } from './project-execution-message.builder.js'

export const TRELLO_CARD_SYNC_OPERATION = 'card.sync'
export const TRELLO_CARD_COMMENT_OPERATION = 'card.comment'
export const TBFERNANDES_TASK_SYNC_OPERATION = 'task.sync'

export type TransitionPropsType = {
  targetStatus: ProjectTaskStatusEnum
  actor: string
  summary: string
  blockedReason?: string
  withoutComment?: boolean
}

export type ProjectMessageContextType = {
  projectEntity: ProjectEntity
  rootTaskEntity: ProjectTaskEntity
  executionId?: string
  dedupePrefix: string
}

// Tudo aqui é determinístico: status, histórico, cartão e mensagens andam sem chamar modelo.
const RECENT_PLAN_REVISIONS_LIMIT = 20

@Injectable()
export class ProjectTaskTrackerService {
  private readonly logger = new Logger(ProjectTaskTrackerService.name)

  constructor(
    private readonly projectTaskRepository: ProjectTaskRepositoryPort,
    private readonly taskActivityRepository: TaskActivityRepositoryPort,
    private readonly outboxService: OutboxService,
    private readonly sendAgentMessageUseCase: SendAgentMessageUseCase,
    private readonly planRevisionRepository: PlanRevisionRepositoryPort,
  ) {}

  // Histórico das revisões de plano exibidas: liga solicitante, demanda e revisão e sobrevive ao fim do planejamento.
  async recordPlanRevision(createPlanRevision: CreatePlanRevisionType): Promise<PlanRevisionType> {
    return this.planRevisionRepository.append(createPlanRevision)
  }

  async findLatestPlanRevision(demandId: string): Promise<PlanRevisionType | undefined> {
    return this.planRevisionRepository.findLatestByDemand(demandId)
  }

  async findRecentPlanRevisions(requesterId: string): Promise<PlanRevisionType[]> {
    return this.planRevisionRepository.findRecentByRequester(requesterId, RECENT_PLAN_REVISIONS_LIMIT)
  }

  async approvePlanRevision(planRevision: PlanRevisionType, approvalEventId: string | undefined, approvalMethod: PlanApprovalMethodType): Promise<void> {
    await this.planRevisionRepository.markApproved(planRevision.id, { approvedAt: new Date(), approvalEventId, approvalMethod })
  }

  // Pedido de parada de uma execução em andamento (atividade CANCELED): o worker para no fim da etapa atual.
  async requestCancel(projectTaskEntity: ProjectTaskEntity): Promise<void> {
    await this.recordActivity(projectTaskEntity, TaskActivityTypeEnum.CANCELED, 'owner', 'Cancelamento pedido pelo proprietário durante a execução')
  }

  async hasCancelRequest(projectTaskEntity: ProjectTaskEntity): Promise<boolean> {
    const [taskActivityEntities] = await this.taskActivityRepository.findMany({
      filter: { projectTaskId: projectTaskEntity.id, projectId: projectTaskEntity.projectId },
      unPaginated: true,
    })
    return taskActivityEntities.some(
      (taskActivityEntity) => taskActivityEntity.projectTaskId === projectTaskEntity.id && taskActivityEntity.toProps().type === TaskActivityTypeEnum.CANCELED,
    )
  }

  async legacyApproval(task: ProjectTaskEntity) {
    const [history] = await this.taskActivityRepository.findMany({ filter: { projectTaskId: task.id, projectId: task.projectId }, unPaginated: true })
    return history.some(
      (a) => a.projectTaskId === task.id && a.projectId === task.projectId && a.type === TaskActivityTypeEnum.APPROVED && a.toProps().actor === 'owner',
    )
  }

  async claimStep(task: ProjectTaskEntity, key: string) {
    return this.taskActivityRepository.recordEvent('step:' + key, task.projectId, 'workflow', key, new Date())
  }

  async transition(projectTaskEntities: ProjectTaskEntity[], transitionProps: TransitionPropsType): Promise<void> {
    for (const projectTaskEntity of projectTaskEntities) {
      await this.transitionOne(projectTaskEntity, transitionProps)
    }
  }

  async recordActivity(projectTaskEntity: ProjectTaskEntity, activityType: TaskActivityTypeEnum, actor: string, summary: string): Promise<void> {
    await this.taskActivityRepository.save(
      TaskActivityEntity.create({ projectId: projectTaskEntity.projectId, projectTaskId: projectTaskEntity.id, type: activityType, actor, summary }),
    )
  }

  async saveAndSync(projectTaskEntity: ProjectTaskEntity): Promise<void> {
    await this.projectTaskRepository.save(projectTaskEntity)
    await this.enqueueSync(projectTaskEntity)
  }

  // A chave leva a versão: cada mudança gera uma entrega, e reentregar a mesma versão não duplica nada.
  async enqueueSync(projectTaskEntity: ProjectTaskEntity): Promise<void> {
    const rootId = projectTaskEntity.demandId
    for (const [target, operation] of [
      [ProjectIntegrationTargetEnum.TRELLO, TRELLO_CARD_SYNC_OPERATION],
      [ProjectIntegrationTargetEnum.TBFERNANDES, TBFERNANDES_TASK_SYNC_OPERATION],
    ] as const) {
      await this.outboxService.enqueue({
        target,
        operation,
        idempotencyKey: `${target}:${operation}:${projectTaskEntity.id}:v${projectTaskEntity.version}`,
        payload:
          target === ProjectIntegrationTargetEnum.TBFERNANDES
            ? { projectTaskId: rootId }
            : { projectTaskId: projectTaskEntity.id, taskVersion: projectTaskEntity.version },
      })
    }
  }

  // Mesma chave do enqueueSync, sem a versão: a entrega mais recente de qualquer versão do cartão desta tarefa.
  async findLatestCardSync(projectTaskEntity: ProjectTaskEntity): Promise<OutboxMessageEntity | undefined> {
    return this.outboxService.findLatestDelivery(`${ProjectIntegrationTargetEnum.TRELLO}:${TRELLO_CARD_SYNC_OPERATION}:${projectTaskEntity.id}:`)
  }

  async findLatestActivity(projectTaskEntity: ProjectTaskEntity): Promise<TaskActivityEntity | undefined> {
    return this.taskActivityRepository.findLatestByTask(projectTaskEntity.id)
  }

  async enqueueCardComment(projectTaskEntity: ProjectTaskEntity, text: string, commentKey: string): Promise<void> {
    await this.outboxService.enqueue({
      target: ProjectIntegrationTargetEnum.TRELLO,
      operation: TRELLO_CARD_COMMENT_OPERATION,
      idempotencyKey: `${ProjectIntegrationTargetEnum.TRELLO}:${TRELLO_CARD_COMMENT_OPERATION}:${projectTaskEntity.id}:${commentKey}`,
      payload: { projectTaskId: projectTaskEntity.id, text },
    })
  }

  async sendMessages(projectMessageContext: ProjectMessageContextType, stageMessages: StageMessageType[]): Promise<void> {
    for (const [messageIndex, stageMessage] of stageMessages.entries()) {
      await this.sendAgentMessageUseCase.execute({
        projectId: projectMessageContext.projectEntity.id,
        projectTaskId: projectMessageContext.rootTaskEntity.id,
        taskCode: projectMessageContext.rootTaskEntity.code,
        executionId: projectMessageContext.executionId,
        correlationId: projectMessageContext.rootTaskEntity.demandId,
        senderAgentId: stageMessage.senderAgentId,
        recipientAgentId: stageMessage.recipientAgentId,
        type: stageMessage.type,
        content: stageMessage.content,
        internalContent: stageMessage.internalContent,
        requiresResponse: stageMessage.requiresResponse,
        dedupeKey: `${projectMessageContext.dedupePrefix}:${messageIndex}`,
        externalChannel: stageMessage.internalOnly ? undefined : projectMessageContext.projectEntity.integrations.slack?.channelId,
        threadKey: projectMessageContext.rootTaskEntity.id,
      })
    }
  }

  // Evento fora de ordem ou repetido (ex: falha depois de concluída) não derruba a execução: só fica registrado.
  private async transitionOne(projectTaskEntity: ProjectTaskEntity, transitionProps: TransitionPropsType): Promise<void> {
    const fromStatus = projectTaskEntity.status
    if (fromStatus === transitionProps.targetStatus) return
    if (!projectTaskEntity.canMoveTo(transitionProps.targetStatus)) {
      this.logger.warn({
        event: LogEventEnum.PROJECT_TASK_TRANSITION_IGNORED,
        taskCode: projectTaskEntity.code,
        fromStatus,
        toStatus: transitionProps.targetStatus,
      })
      return
    }
    projectTaskEntity.moveTo(transitionProps.targetStatus, transitionProps.blockedReason)
    await this.taskActivityRepository.save(
      TaskActivityEntity.create({
        projectId: projectTaskEntity.projectId,
        projectTaskId: projectTaskEntity.id,
        type: TaskActivityTypeEnum.STATUS_CHANGED,
        actor: transitionProps.actor,
        taskVersion: projectTaskEntity.version,
        fromStatus,
        toStatus: transitionProps.targetStatus,
        summary: transitionProps.summary,
      }),
    )
    await this.saveAndSync(projectTaskEntity)
    const decisions: Partial<Record<ProjectTaskStatusEnum, string>> = {
      [ProjectTaskStatusEnum.TODO]: 'Plano aprovado pelo proprietário.',
      [ProjectTaskStatusEnum.IN_DEVELOPMENT]: 'Plano técnico concluído. Tarefa em execução.',
      [ProjectTaskStatusEnum.IN_REVIEW]: 'Implementação enviada para revisão.',
      [ProjectTaskStatusEnum.DOCUMENTATION]: 'Revisão aprovada. Documentação liberada.',
      [ProjectTaskStatusEnum.BLOCKED]: 'Tarefa bloqueada. Aguardando decisão do proprietário.',
      [ProjectTaskStatusEnum.DONE]: 'Tarefa concluída no NOUS.',
    }
    const decision =
      fromStatus === ProjectTaskStatusEnum.IN_REVIEW && projectTaskEntity.status === ProjectTaskStatusEnum.IN_DEVELOPMENT
        ? 'Revisão solicitou correções.'
        : decisions[projectTaskEntity.status]
    if (decision && !transitionProps.withoutComment)
      await this.enqueueCardComment(projectTaskEntity, projectTaskEntity.code + ' · ' + decision, 'v' + projectTaskEntity.version)
  }
}
