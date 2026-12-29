import { policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { McpGateway } from './mcp-gateway.service.js'
import { RepositoryHostToolsService } from './repository-host-tools.service.js'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { TaskManager } from './task-manager.service.js'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { Injectable, Logger } from '@nestjs/common'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { CreateTaskUseCase, FindTaskByIdUseCase, RequeueTaskUseCase, TaskOriginEnum, TaskStatusEnum } from '../../../tasks/index.js'
import type { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import type { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectExecutionStageEnum as Stage } from '../../domain/enums/project-execution-stage.enum.js'
import { ProjectTaskStatusEnum as Status } from '../../domain/enums/project-task-status.enum.js'
import { TaskActivityTypeEnum } from '../../domain/enums/task-activity-type.enum.js'
import { ProjectBoardPort } from '../../domain/ports/project-board.port.js'
import { ProjectRepositoryPort } from '../../domain/ports/project.repository.port.js'
import { ProjectTaskRepositoryPort } from '../../domain/ports/project-task.repository.port.js'
import { RoadmapDocumentPort } from '../../domain/ports/roadmap-document.port.js'
import type { HumanDecisionType } from '../../domain/types/human-decision.type.js'
import type { PlanRevisionType } from '../../domain/types/plan-revision.type.js'
import { ProjectManagementEnvironmentSchema } from '../../infrastructure/project-management-environment.schema.js'
import type { RecordProjectExecutionStepDTO } from '../dtos/record-project-execution-step.dto.js'
import { findAnswerAmbiguity } from './human-decision.interpreter.js'
import { HumanDecisionService, buildDecisionHistory } from './human-decision.service.js'
import { buildApprovalMessages, buildStageMessages, isCardWorthy } from './project-execution-message.builder.js'
import { describeTask } from './project-plan.builder.js'
import { buildProjectQueue } from './project-queue.builder.js'
import { markRoadmapItemDone } from './roadmap-document.parser.js'
import { buildStepComment } from './project-step-comment.builder.js'
import { ProjectTaskTrackerService } from './project-task-tracker.service.js'
import { describeTaskStatus } from './task-status-label.builder.js'

export class CardPendingError extends Error {
  constructor(readonly movementPending = false) {
    super('Aguardando confirmação do cartão no Trello')
  }
}

// Cancelada pelo dono: a execução para antes da próxima etapa e não repete nem retenta.
export class ExecutionCanceledError extends Error {
  constructor(readonly taskCode: string) {
    super('Execução cancelada pelo proprietário')
  }
}

export const CANCELED_EXECUTION_REASON = 'Cancelada pelo proprietário'

const transitions: Partial<Record<Stage, Status>> = {
  [Stage.PLANNED]: Status.IN_DEVELOPMENT,
  [Stage.BLOCKED]: Status.BLOCKED,
  [Stage.DEVELOPED]: Status.IN_REVIEW,
  [Stage.CHANGES_REQUESTED]: Status.IN_DEVELOPMENT,
  [Stage.REVIEW_APPROVED]: Status.DOCUMENTATION,
  [Stage.FAILED]: Status.BLOCKED,
  [Stage.COMPLETED]: Status.DONE,
}

// Mensagem de aprovação: id do evento no canal e quando foi enviada (relógio do WhatsApp, em segundos).
export type ApprovalEventType = { eventId?: string; sentAt?: Date }

// Folga para o relógio do WhatsApp e o do servidor não recusarem uma aprovação legítima enviada logo depois do plano.
const APPROVAL_CLOCK_TOLERANCE_MS = 2_000

// Aprovação enviada antes de a revisão atual ser exibida se referia a outra versão do plano (C22).
function isApprovalOlderThan(sentAt: Date | undefined, planRevision: PlanRevisionType | undefined): boolean {
  if (!sentAt || !planRevision) return false
  return sentAt.getTime() < planRevision.shownAt.getTime() - APPROVAL_CLOCK_TOLERANCE_MS
}

function buildAwaitingAnswerReply(task: ProjectTaskEntity, pendingQuestion?: string): string {
  const text = pendingQuestion ?? task.blockedReason
  const question = text ? ':\n' + text : '.'
  return task.code + ' parou esperando uma decisão sua' + question + '\n\nMe responde aqui (pode ser "decida você") que eu sigo com a resposta.'
}

// O estado do cartão não prova que há trabalho acontecendo: a resposta aponta para a conferência da execução.
function buildNotStoppedReply(task: ProjectTaskEntity): string {
  return (
    task.code +
    ' não está parada (agora está ' +
    describeTaskStatus(task.status) +
    '). Se parecer travada, manda “diagnóstico ' +
    task.code +
    '” que eu confiro.'
  )
}

// Mensagem que trouxe a resposta: id no canal e quando foi enviada.
export type AnswerEventType = { messageId?: string; sentAt?: Date }

// Resposta enviada antes de a pergunta atual existir se referia a outra versão dela.
function isAnswerOlderThan(sentAt: Date | undefined, humanDecision: HumanDecisionType): boolean {
  return Boolean(sentAt) && sentAt!.getTime() < humanDecision.createdAt.getTime() - APPROVAL_CLOCK_TOLERANCE_MS
}

export type DemandCompletedListenerType = (demandRoot: ProjectTaskEntity, requesterId: string) => Promise<void>

// Projeto com outra tarefa em andamento ou parada: a demanda aprovada espera a vez.
export function buildQueueWaitText(holder: ProjectTaskEntity): string {
  return ' Entra na fila do projeto: antes, ' + holder.code + ' (' + describeTaskStatus(holder.status) + ') precisa terminar, ser retomada ou cancelada.'
}

@Injectable()
export class ProjectExecutionService {
  private readonly logger = new Logger(ProjectExecutionService.name)
  private readonly config = createEnvironment(ProjectManagementEnvironmentSchema)
  private readonly demandCompletedListeners: DemandCompletedListenerType[] = []
  constructor(
    private readonly unit: UnitOfWorkPort,
    private readonly projects: ProjectRepositoryPort,
    private readonly tasks: ProjectTaskRepositoryPort,
    private readonly tracker: ProjectTaskTrackerService,
    private readonly create: CreateTaskUseCase,
    private readonly board: ProjectBoardPort,
    private readonly gateway?: McpGateway,
    private readonly repositoryHostTools?: RepositoryHostToolsService,
    private readonly requeueTask?: RequeueTaskUseCase,
    private readonly roadmapDocuments?: RoadmapDocumentPort,
    private readonly humanDecisions?: HumanDecisionService,
    private readonly findTask?: FindTaskByIdUseCase,
  ) {}

  // Avisado depois do commit, quando todas as tarefas de uma demanda terminam (o Atlas monta a próxima fase do roadmap).
  onDemandCompleted(listener: DemandCompletedListenerType): void {
    this.demandCompletedListeners.push(listener)
  }

  // Retomada pedida pelo dono: a mesma execução volta para a fila e continua pelo diário de etapas, sem abrir outra tarefa.
  async resume(blocked: ProjectTaskEntity): Promise<string> {
    return this.unit.run(async () => {
      const demand = await this.tasks.lockDemand(blocked.demandId)
      const task = demand.find((demandTask) => demandTask.id === blocked.id)
      if (!task || task.projectId !== blocked.projectId) return 'Não encontrei ' + blocked.code + ' neste projeto.'
      const notResumable = await this.describeNotResumable(task)
      if (notResumable) return notResumable
      const project = await this.projects.findOneById(task.projectId)
      if (!project.isActive || (!project.workspacePath && (!task.operation || policies[task.operation.category].technical)))
        return 'O projeto de ' + task.code + ' não está ativo ou não tem diretório autorizado. A tarefa continua bloqueada.'
      const executionId = task.executionTaskIds.at(-1)
      if (!executionId || !this.requeueTask) return task.code + ' não tem execução para retomar. A tarefa continua bloqueada.'
      const requeued = await this.requeueExecution(executionId)
      if (!requeued) return buildAwaitingAnswerReply(task, (await this.humanDecisions?.findPendingByTask(task.id))?.question)
      await this.humanDecisions?.supersedePending(task.id)
      await this.tracker.transition([task], {
        actor: 'owner',
        targetStatus: Status.IN_DEVELOPMENT,
        summary: 'Retomada autorizada pelo proprietário',
        withoutComment: true,
      })
      await this.tracker.recordActivity(task, TaskActivityTypeEnum.EXECUTION_LINKED, 'owner', 'Retomada da execução ' + executionId)
      await this.tracker.enqueueCardComment(
        task,
        task.code + ' · Retomada autorizada pelo proprietário. Continua de onde parou.',
        'resume:' + executionId + ':v' + task.version,
      )
      return task.code + ' retomada. Assim que o cartão chegar em Desenvolvimento eu continuo de onde parou.'
    })
  }

  // Resposta do dono à pergunta que parou a tarefa: uma execução nova da MESMA tarefa, com todas as decisões no contexto.
  // O trabalho já feito continua no workspace; a tarefa segue segurando a fila do projeto.
  async answer(blocked: ProjectTaskEntity, answerText: string, requesterId: string, answerEvent: AnswerEventType = {}): Promise<string> {
    return this.unit.run(async () => {
      const demand = await this.tasks.lockDemand(blocked.demandId)
      const task = demand.find((demandTask) => demandTask.id === blocked.id)
      if (!task || task.projectId !== blocked.projectId) return 'Não encontrei ' + blocked.code + ' neste projeto.'
      const complement = await this.complementUnstartedAnswer(task, answerText, requesterId, answerEvent)
      if (complement) return complement
      const notResumable = await this.describeNotResumable(task)
      if (notResumable) return notResumable
      const pendingDecision = await this.humanDecisions?.findPendingByTask(task.id)
      const refusal = pendingDecision && this.describeRefusedAnswer(task, pendingDecision, answerText, answerEvent)
      if (refusal) return refusal
      const answeredDecision = await this.registerAnswer(task, pendingDecision, answerText, requesterId, answerEvent)
      if (pendingDecision && !answeredDecision) return 'A pergunta da ' + task.code + ' já tinha sido respondida. Não repeti nada.'
      const request = [describeTask(task, demand), await this.findDecisionHistory(task.id)].filter(Boolean).join('\n\n')
      const execution = await this.create.execute({ request, origin: TaskOriginEnum.WHATSAPP, requesterId }, 'after-card')
      if (answeredDecision) await this.humanDecisions?.linkExecution(answeredDecision, execution.id)
      task.linkExecution(execution.id)
      await this.tracker.transition([task], {
        actor: 'owner',
        targetStatus: Status.IN_DEVELOPMENT,
        summary: 'Pergunta respondida pelo proprietário',
        withoutComment: true,
      })
      await this.tracker.recordActivity(task, TaskActivityTypeEnum.EXECUTION_LINKED, 'owner', 'Resposta do proprietário · execução ' + execution.id)
      await this.tracker.enqueueCardComment(
        task,
        task.code + ' · Pergunta respondida pelo proprietário. Continua com a decisão dele.',
        'answer:' + execution.id,
      )
      return task.code + ' destravada com a sua resposta. Está na fila e eu aviso aqui quando um agente começar, sem abrir demanda nova.'
    })
  }

  // A execução com a resposta ainda não começou: o que o dono mandar agora entra nela, sem criar outra.
  private async complementUnstartedAnswer(
    task: ProjectTaskEntity,
    response: string,
    answeredBy: string,
    { messageId }: AnswerEventType,
  ): Promise<string | undefined> {
    const executionId = task.executionTaskIds.at(-1)
    if (task.status !== Status.IN_DEVELOPMENT || task.executionTaskIds.length < 2 || !executionId || !this.humanDecisions || !this.findTask) return undefined
    const execution = await this.findTask.execute(executionId)
    if (execution.status !== TaskStatusEnum.QUEUED || execution.startedAt) return undefined
    const answered = (await this.humanDecisions.findManyByTask(task.id)).some((humanDecision) => humanDecision.response === response)
    if (answered) return 'Essa resposta da ' + task.code + ' já está registrada. A execução ' + executionId.slice(0, 8) + ' leva ela quando começar.'
    const humanDecision = await this.humanDecisions.recordAnswered(await this.projects.findOneById(task.projectId), task, executionId, {
      question: 'complemento enviado antes de a execução começar',
      response,
      answeredBy,
      responseMessageId: messageId,
    })
    await this.humanDecisions.linkExecution(humanDecision, executionId)
    return 'Somei à decisão da ' + task.code + '. A execução ainda não começou e vai levar tudo o que você respondeu, inteiro.'
  }

  private describeRefusedAnswer(
    task: ProjectTaskEntity,
    humanDecision: HumanDecisionType,
    answerText: string,
    { sentAt }: AnswerEventType,
  ): string | undefined {
    if (isAnswerOlderThan(sentAt, humanDecision))
      return 'Sua mensagem é anterior à pergunta atual da ' + task.code + ', então não apliquei. A que está valendo é:\n' + humanDecision.question
    const ambiguity = findAnswerAmbiguity(answerText, humanDecision)
    return ambiguity && 'Não apliquei na ' + task.code + ': ' + ambiguity + '. A pergunta é:\n' + humanDecision.question + '\n\nQual delas?'
  }

  private async registerAnswer(
    task: ProjectTaskEntity,
    pendingDecision: HumanDecisionType | undefined,
    response: string,
    answeredBy: string,
    { messageId }: AnswerEventType,
  ): Promise<HumanDecisionType | undefined> {
    if (!this.humanDecisions) return undefined
    if (pendingDecision) return (await this.humanDecisions.claimAnswer(pendingDecision, response, answeredBy, messageId)) ? pendingDecision : undefined
    return this.humanDecisions.recordAnswered(await this.projects.findOneById(task.projectId), task, task.executionTaskIds.at(-1)!, {
      question: task.blockedReason ?? 'não registrada',
      response,
      answeredBy,
      responseMessageId: messageId,
    })
  }

  private async findDecisionHistory(projectTaskId: string): Promise<string> {
    return buildDecisionHistory((await this.humanDecisions?.findManyByTask(projectTaskId)) ?? [])
  }

  async markQuestionSent(executionTaskId: string): Promise<void> {
    await this.humanDecisions?.markSent(executionTaskId)
  }

  // Só falha ou revisão esgotada voltam para a fila; execução esperando respostas segue pelo fluxo de perguntas.
  private async requeueExecution(executionId: string): Promise<boolean> {
    try {
      await this.requeueTask?.execute(executionId)
      return true
    } catch (error) {
      if (error instanceof DomainException && error.status === ExceptionStatusEnum.CONFLICT) return false
      throw error
    }
  }

  async approve(root: ProjectTaskEntity, requesterId: string, explicitCode?: string, approvalEvent?: ApprovalEventType) {
    return this.unit.run(async () => {
      const demand = await this.tasks.lockDemand(root.id)
      if (
        root.isDemandRoot &&
        demand.length &&
        demand.every((t) => t.operation?.approval && t.projectId === root.projectId && t.status !== Status.AWAITING_APPROVAL)
      )
        return 'Aprovação já registrada para ' + root.code + '. Estado atual · ' + (demand.find((t) => t.id === root.id)?.status ?? root.status)
      if (!root.isDemandRoot || !demand.length || demand.some((t) => t.projectId !== root.projectId || t.status !== Status.AWAITING_APPROVAL))
        return 'Esse plano não está mais aguardando aprovação.'
      const project = await this.projects.findOneById(root.projectId)
      if (demand.some((t) => (t.operation ?? TaskManager.identify(project, describeTask(t, demand))).specific) && explicitCode !== root.code)
        return 'Essa operação exige autorização específica. Envie “aprovo ' + root.code + '” para o escopo apresentado.'
      if (!project.isActive || (!project.workspacePath && demand.some((t) => !t.operation || policies[t.operation.category].technical)))
        return 'Configure o diretório autorizado do projeto antes de aprovar.'
      if (demand.some((t) => !t.assignedAgent || !project.availableAgents.includes(t.assignedAgent))) return 'Há um agente indisponível neste plano.'
      const planRevision = await this.tracker.findLatestPlanRevision(root.id)
      if (isApprovalOlderThan(approvalEvent?.sentAt, planRevision))
        return 'O plano ' + root.code + ' mudou depois da sua mensagem de aprovação. Confira a versão atual e aprove de novo.'
      for (const task of demand) TaskManager.authorize(project, task, requesterId)
      await this.tracker.transition(demand, { actor: 'owner', targetStatus: Status.TODO, summary: 'Plano aprovado pelo proprietário no WhatsApp' })
      if (planRevision) await this.tracker.approvePlanRevision(planRevision, approvalEvent?.eventId, explicitCode === root.code ? 'code' : 'implicit')
      for (const task of demand) await this.tracker.recordActivity(task, TaskActivityTypeEnum.APPROVED, 'owner', 'Aprovação explícita de ' + root.code)
      await this.tracker.enqueueCardComment(root, root.code + ' · Pedido original do proprietário:\n\n' + root.description, 'owner-request')
      const holder = await this.scheduleNext(project, requesterId)
      const ready = this.board.isEnabled() && project.integrations.trello?.boardId
      return (
        'Plano ' +
        root.code +
        ' aprovado. ' +
        (ready ? 'Cada execução aguarda o cartão no Trello e suas dependências.' : 'Execução pendente. Ative e vincule o Trello e rode trello:sync.') +
        (holder && !demand.some((task) => task.id === holder.id) ? buildQueueWaitText(holder) : '')
      )
    })
  }

  // Libera a fila do projeto depois de uma conclusão ou cancelamento. Devolve quem ainda segura a fila, se houver.
  async releaseQueue(projectId: string, requesterId: string): Promise<ProjectTaskEntity | undefined> {
    return this.unit.run(async () => this.scheduleNext(await this.projects.findOneById(projectId), requesterId))
  }

  private async scheduleNext(project: ProjectEntity, requesterId: string): Promise<ProjectTaskEntity | undefined> {
    await this.projects.lockProject(project.id)
    const projectTasks = await this.tasks.findManyByProject(project.id)
    const { holder, next } = buildProjectQueue(projectTasks)
    if (!next) return holder
    const demand = projectTasks.filter((task) => task.demandId === next.demandId)
    const execution = await this.create.execute({ request: describeTask(next, demand), origin: TaskOriginEnum.WHATSAPP, requesterId }, 'after-card')
    next.linkExecution(execution.id)
    // A aprovação enfileira o sync inicial na mesma transação; quem entra depois (dependência ou fila) exige nova entrega.
    await this.tracker.saveAndSync(next)
    await this.tracker.recordActivity(next, TaskActivityTypeEnum.EXECUTION_LINKED, 'project_manager', 'Execução ' + execution.id)
    await this.tracker.sendMessages(
      { projectEntity: project, rootTaskEntity: next, executionId: execution.id, dedupePrefix: execution.id + ':assigned' },
      buildApprovalMessages(next, 1),
    )
    return undefined
  }

  // Só bloqueada sem pedido de cancelamento é retomável. Concluída e cancelada não reabrem: trabalho novo vira plano novo.
  private async describeNotResumable(task: ProjectTaskEntity): Promise<string | undefined> {
    if (task.status === Status.DONE) return task.code + ' já foi concluída. Não há o que retomar; se precisa de algo novo, me pede um plano.'
    if (task.status === Status.CANCELED) return task.code + ' foi cancelada. Retomar não reabre; se ainda precisa, me pede um plano novo.'
    if (await this.tracker.hasCancelRequest(task)) return task.code + ' está parando a seu pedido. Não retomo uma tarefa com cancelamento pedido.'
    if (task.status !== Status.BLOCKED) return buildNotStoppedReply(task)
    return undefined
  }

  // Chamado antes de começar e depois de cada etapa: cancelada, ou com parada pedida, não segue para a próxima etapa.
  async validateNotCanceled(executionTaskId: string): Promise<void> {
    const task = await this.tasks.findOneByExecutionTaskId(executionTaskId)
    if (!task || task.executionTaskIds.at(-1) !== executionTaskId) return
    if (task.status === Status.CANCELED || (!task.isClosed && (await this.tracker.hasCancelRequest(task)))) throw new ExecutionCanceledError(task.code)
  }

  // A execução parou no fim de uma etapa por pedido do dono: a tarefa passa a cancelada (via bloqueada, a transição permitida).
  async finishCancellation(executionTaskId: string, requesterId?: string): Promise<void> {
    const linked = await this.tasks.findOneByExecutionTaskId(executionTaskId)
    if (!linked) return
    await this.unit.run(async () => {
      const demand = await this.tasks.lockDemand(linked.demandId)
      const task = demand.find((demandTask) => demandTask.id === linked.id)
      if (!task || task.isClosed) return
      for (const targetStatus of [Status.BLOCKED, Status.CANCELED])
        await this.tracker.transition([task], {
          actor: 'owner',
          targetStatus,
          summary: 'Execução parada a pedido do proprietário',
          blockedReason: CANCELED_EXECUTION_REASON,
          withoutComment: true,
        })
      if (requesterId) await this.scheduleNext(await this.projects.findOneById(task.projectId), requesterId)
    })
  }

  // Antes de QUEUED → RUNNING, inclusive para jobs antigos ou reentregues.
  async confirmCard(executionId: string, justMoved = false) {
    const task = await this.tasks.findOneByExecutionTaskId(executionId)
    if (!task) return undefined
    if (task.status === Status.CANCELED && task.executionTaskIds.at(-1) === executionId) throw new ExecutionCanceledError(task.code)
    const project = await this.projects.findOneById(task.projectId)
    const ref = task.externalReferences.trello
    const integration = project.integrations.trello
    if (
      !this.config.PROJECT_MANAGEMENT_ENABLED ||
      !project.isActive ||
      (!project.workspacePath && (!task.operation || policies[task.operation.category].technical)) ||
      task.executionTaskIds.at(-1) !== executionId ||
      ![Status.TODO, Status.IN_DEVELOPMENT, Status.IN_REVIEW, Status.DOCUMENTATION].includes(task.status)
    )
      throw new Error('Execução fora do escopo aprovado')
    if (!task.operation) {
      // Só planos legados ainda na fila, com aceite verificável e sem efeitos incertos.
      await this.unit.run(async () => {
        const demand = await this.tasks.lockDemand(task.demandId)
        const saved = demand.find((t) => t.id === task.id)
        if (!saved || saved.status !== Status.TODO || saved.executionTaskIds.at(-1) !== executionId) throw Error('Execução legada requer reconciliação')
        if (!saved.operation) {
          if (!(await this.tracker.legacyApproval(saved))) throw Error('Falta evidência da aprovação original')
          // Plano antigo sem operação gravada: só segue se o texto disser o que fazer. Sem isso, bloqueia para reavaliar.
          const legacyRequest = describeTask(saved, demand)
          if (!TaskManager.classify(legacyRequest)) throw Error('Operação legada sem tipo reconhecido: reavalie o plano')
          const op = TaskManager.identify(project, legacyRequest)
          if (op.specific || op.fetch) throw Error('Operação legada requer aprovação específica')
          saved.setOperation(op)
          TaskManager.authorize(project, saved, 'legacy-owner')
          await this.tasks.save(saved)
        }
        task.setOperation(saved.operation!)
      })
    }
    TaskManager.policy(project, task)
    if (!this.board.isEnabled() || !ref?.cardId || !integration || ref.boardId !== integration.boardId || !integration.listIds[task.status])
      throw new CardPendingError()
    if (ref.listId !== integration.listIds[task.status]) throw new CardPendingError(justMoved)
    const cards = await this.board.listCards(ref.boardId).catch(() => {
      throw new CardPendingError()
    })
    if (!cards.some((c) => c.id === ref.cardId && !c.closed && c.listId === integration.listIds[task.status])) throw new CardPendingError()
    return ref.cardId
  }

  async context(executionId: string, confirmedCardId?: string) {
    const task = await this.tasks.findOneByExecutionTaskId(executionId)
    if (!task) return
    const project = await this.projects.findOneById(task.projectId)
    if (
      !confirmedCardId ||
      task.externalReferences.trello?.cardId !== confirmedCardId ||
      task.externalReferences.trello.boardId !== project.integrations.trello?.boardId ||
      !this.config.PROJECT_MANAGEMENT_ENABLED ||
      !project.isActive ||
      (!project.workspacePath && (!task.operation || policies[task.operation.category].technical)) ||
      task.executionTaskIds.at(-1) !== executionId ||
      ![Status.TODO, Status.IN_DEVELOPMENT, Status.IN_REVIEW, Status.DOCUMENTATION].includes(task.status)
    )
      throw new Error('Execução fora do escopo aprovado')
    const policy = TaskManager.policy(project, task)
    const request = [describeTask(task, await this.tasks.findManyByDemand(task.demandId)), await this.findDecisionHistory(task.id)].filter(Boolean).join('\n\n')
    const budget = project.findSettingNumber('monthlyBudgetUsd') ?? this.config.PROJECT_MONTHLY_BUDGET_USD
    const now = new Date()
    if (budget && (await this.tasks.sumCostSince(project.id, new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)))) >= budget)
      throw new Error('Orçamento mensal esgotado')
    return {
      projectTaskId: task.id,
      taskCode: task.code,
      taskTitle: task.title,
      trelloCardId: confirmedCardId,
      projectId: project.id,
      projectAgents: project.availableAgents,
      timeoutMs: this.config.PROJECT_EXECUTION_TIMEOUT_MS,
      tokenLimit: this.config.PROJECT_TASK_MAX_TOKENS,
      policy,
      request,
      projectTools: {
        supervisor: [...(this.gateway?.tools(project, AgentRoleEnum.SUPERVISOR) ?? []), ...this.findRepositoryTools(project, AgentRoleEnum.SUPERVISOR)],
        developer: this.findRepositoryTools(project, AgentRoleEnum.DEVELOPER),
        reviewer: [...(this.gateway?.tools(project, AgentRoleEnum.REVIEWER) ?? []), ...this.findRepositoryTools(project, AgentRoleEnum.REVIEWER)],
      },
      workspacePath: project.workspacePath,
      readablePaths: policy?.professional || policy?.confidential ? [] : await this.findOwnProjectPaths(),
      context: project.knowledgeContext,
      taskBudget: project.findSettingNumber('taskBudgetUsd') ?? this.config.PROJECT_TASK_BUDGET_USD,
    }
  }

  // Todos menos os profissionais: código de trabalho não entra em tarefa da conta pessoal.
  private async findOwnProjectPaths(): Promise<string[]> {
    const ownProjects = (await this.projects.findAllActive()).filter((project) => project.category !== ProjectCategoryEnum.PROFESSIONAL)
    return [...new Set(ownProjects.flatMap((project) => project.workspacePath ?? []))]
  }

  private findRepositoryTools(project: ProjectEntity, role: AgentRoleEnum) {
    return this.repositoryHostTools?.tools(project, role) ?? []
  }

  async checkTokens(projectId: string, executionId: string, limit: number) {
    if (limit && (await this.tasks.usage(projectId, new Date(0), executionId)).tokens >= limit) throw new Error('Orçamento de tokens esgotado')
  }

  async record(step: RecordProjectExecutionStepDTO, requesterId?: string) {
    const linked = await this.tasks.findOneByExecutionTaskId(step.executionTaskId)
    if (!linked) return
    let completedDemandRoot: ProjectTaskEntity | undefined
    const recorded = await this.unit.run(async () => {
      const demand = await this.tasks.lockDemand(linked.demandId)
      const current = demand.find((t) => t.id === linked.id)
      if (!current || current.isClosed || current.status === Status.BLOCKED || current.executionTaskIds.at(-1) !== step.executionTaskId) return
      const project = await this.projects.findOneById(current.projectId)
      const target = step.stage === Stage.DEVELOPED && !step.goesToReview ? undefined : transitions[step.stage]
      if (target && !current.canMoveTo(target)) return
      // Cada transferência é um evento próprio: duas dúvidas na mesma rodada não colidem, e o replay da mesma não publica de novo.
      const stepKey = [
        step.executionTaskId,
        step.stage,
        step.reviewRound ?? 0,
        ...(step.attempt ? ['attempt' + step.attempt] : []),
        ...(step.handoff ? ['handoff:' + step.handoff.id] : []),
      ].join(':')
      if ((step.reviewRound !== undefined || step.stage !== Stage.DEVELOPED) && !(await this.tracker.claimStep(current, stepKey))) return false
      if (step.stage === Stage.COMPLETED || step.stage === Stage.FAILED || step.stage === Stage.BLOCKED || step.stage === Stage.DEVELOPED)
        await this.tracker.recordActivity(
          current,
          step.stage === Stage.COMPLETED
            ? TaskActivityTypeEnum.COMPLETED
            : step.stage === Stage.DEVELOPED
              ? TaskActivityTypeEnum.EXECUTION_LINKED
              : TaskActivityTypeEnum.FAILED,
          step.stage,
          redactSecretText(
            [stepKey, step.failureReason, step.resultSummary, step.changedFilesCount === undefined ? '' : String(step.changedFilesCount) + ' arquivos']
              .filter(Boolean)
              .join(' · '),
          ).slice(0, 1500),
        )
      if (step.stage === Stage.STARTED) await this.humanDecisions?.markResumed(step.executionTaskId)
      if (step.stage === Stage.BLOCKED && step.blockingQuestionsCount && step.resultSummary)
        await this.humanDecisions?.open(project, current, step.executionTaskId, step.resultSummary, step.askedRequesterId)
      const reason = step.failureReason ?? 'Aguardando decisão do proprietário'
      if (step.totalCostUsd || target === Status.DONE) {
        current.recordResult(target === Status.DONE ? 'Execução concluída no NOUS.' : undefined, step.totalCostUsd)
        if (target === Status.DONE) current.completeChecklist()
        if (!target) await this.tasks.save(current)
      }
      if (target)
        await this.tracker.transition([current], {
          actor: step.stage,
          summary: target === Status.BLOCKED ? reason : step.stage,
          targetStatus: target,
          blockedReason: reason,
          withoutComment: true,
        })
      const sensitive = TaskManager.sensitive(project)
      if (isCardWorthy(step, sensitive)) await this.tracker.enqueueCardComment(current, buildStepComment(current.code, step), stepKey)
      await this.tracker.sendMessages(
        {
          projectEntity: project,
          rootTaskEntity: current,
          executionId: step.executionTaskId,
          dedupePrefix: [step.executionTaskId, step.stage, step.reviewRound ?? 0, ...(step.handoff ? [step.handoff.id] : [])].join(':'),
        },
        buildStageMessages(step, { sensitive }),
      )
      if (target === Status.DONE) {
        await this.markRoadmapItem(project, current)
        if (demand.every((task) => task.status === Status.DONE)) completedDemandRoot = demand.find((task) => task.isDemandRoot)
      }
      if (target === Status.DONE && requesterId) await this.scheduleNext(project, requesterId)
      return true
    })
    if (completedDemandRoot && requesterId) await this.notifyDemandCompleted(completedDemandRoot, requesterId)
    return recorded
  }

  // Best-effort: o documento pode ter mudado; a tarefa concluída não volta atrás por isso.
  private async markRoadmapItem(project: ProjectEntity, task: ProjectTaskEntity): Promise<void> {
    const roadmap = task.externalReferences.roadmap
    if (!roadmap || !project.workspacePath || !this.roadmapDocuments) return
    try {
      const marked = markRoadmapItemDone(await this.roadmapDocuments.read(project.workspacePath, roadmap.path), roadmap.item)
      if (marked !== undefined) return await this.roadmapDocuments.write(project.workspacePath, roadmap.path, marked)
      this.logger.warn({ event: LogEventEnum.PROJECT_ROADMAP_ITEM_NOT_MARKED, taskCode: task.code, message: 'roadmap item not open anymore' })
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.PROJECT_ROADMAP_ITEM_NOT_MARKED, taskCode: task.code, error })
    }
  }

  private async notifyDemandCompleted(demandRoot: ProjectTaskEntity, requesterId: string): Promise<void> {
    for (const listener of this.demandCompletedListeners) {
      try {
        await listener(demandRoot, requesterId)
      } catch (error) {
        this.logger.error({ event: LogEventEnum.PROJECT_ROADMAP_CONTINUE_FAILED, taskCode: demandRoot.code, error })
      }
    }
  }
}
