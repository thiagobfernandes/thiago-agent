import { parseRequestEnvelope } from '../../../../shared/agent-kit/domain/request-envelope.js'
import { TransientStepError, UncertainStepError, WorkflowJournal, findFailedNode } from '../workflows/workflow-journal.js'
import { classifyRequest, policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import {
  CardPendingError,
  AtlasService,
  CANCELED_EXECUTION_REASON,
  ExecutionCanceledError,
  ProjectExecutionService,
  ProjectExecutionStageEnum as Stage,
} from '../../../project-management/index.js'
import type { ProjectHandoffStepType } from '../../../project-management/index.js'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import { requiresProjectCard } from '../routing/track-route.registry.js'
import { CorrelationContext, type CorrelationContextType } from '../../../../shared/observability/context/correlation-context.js'
import { Injectable, Logger } from '@nestjs/common'
import { ArgosModeEnum, ArgosService, ArgosSubjectKindEnum } from '../../../argos/index.js'
import { TeamMachineService } from '../../../machine/index.js'
import { AgentUsageLimitError } from '../../../../shared/agent-kit/domain/agent-usage-limit.error.js'
import { buildUsageLimitPauseText } from '../builders/usage-limit-pause-message.builder.js'
import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import type { WorkflowStepType } from '../../../../shared/agent-kit/application/workflow/base.workflow.js'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import type { DeveloperAttachmentType, DeveloperMessageType } from '../../../agents/index.js'
import { FindTaskByIdUseCase, TaskStatusEnum, CompleteTaskUseCase, FailTaskUseCase, StartTaskUseCase } from '../../../tasks/index.js'
import type { TaskOutputDTO } from '../../../tasks/index.js'
import { TaskNotifierPort } from '../../domain/ports/task-notifier.port.js'
import { TaskWorkspacePort } from '../../domain/ports/task-workspace.port.js'
import type { TaskWorkspaceType } from '../../domain/types/task-workspace.type.js'
import { ExecuteTaskDTO } from '../dtos/execute-task.dto.js'
import { TaskExecutionOutputDTO } from '../dtos/task-execution-output.dto.js'
import { MAX_REVIEW_ROUNDS, TaskExecutionWorkflow } from '../workflows/task-execution.workflow.js'
import type { TaskExecutionStateType } from '../workflows/task-execution.state.js'
import type { TechnicalHandoffType } from '../workflows/technical-handoff.js'
import { HandoffStatusEnum } from '../../domain/enums/handoff-status.enum.js'
import { buildAdvisorText, buildMachineNoticeText, buildStepFinishedText, buildStepStartedText } from '../workflows/task-progress-message.builder.js'
import { TaskProgressNarrator } from '../services/task-progress.narrator.js'
import { TaskFailureActionEnum } from '../../domain/enums/task-failure-action.enum.js'
import { TaskFailureKindEnum } from '../../domain/enums/task-failure-kind.enum.js'
import { TaskRetryScheduledError } from '../errors/task-retry-scheduled.error.js'
import {
  MAX_AUTOMATIC_RETRIES,
  buildAutomaticRetryDelay,
  buildAutomaticRetryText,
  buildAwaitingOwnerText,
  buildResumeStartedText,
} from '../builders/task-failure-message.builder.js'
import { TaskFailureLogService } from '../services/task-failure-log.service.js'
import { AUTO_RETRYABLE_FAILURES, classifyTaskFailure, describeTaskFailure } from '../services/task-failure.classifier.js'

type RunWorkflowOptionsType = { confirmedCardId?: string; resuming: boolean; attempt: number; reviewRoundLimit: number }

function buildCanceledExecutionText(taskCode: string): string {
  return taskCode + ' parou, como você pediu. Nada novo começa e nada foi desfeito: o que já estava feito continua lá.'
}

// Execução criada antes do registro de decisões: a resposta do dono só existe no pedido da própria execução.
const LEGACY_ANSWER_MARK = 'A execução anterior desta tarefa parou com uma pergunta ao proprietário'

function extractLegacyAnswer(taskRequest: string): string {
  const start = taskRequest.indexOf(LEGACY_ANSWER_MARK)
  return start < 0 ? '' : '\n\n' + taskRequest.slice(start)
}

function buildDeliveryEvidence({ changedFiles, reviewApproved, reviewRounds, openReviewIssues }: TaskExecutionOutputDTO): string {
  return [
    `Arquivos alterados: ${changedFiles.length ? changedFiles.join(', ') : 'nenhum'}`,
    `Revisão: ${reviewApproved === undefined ? 'não registrada' : reviewApproved ? 'aprovada' : 'não aprovada'} em ${reviewRounds} rodada(s)`,
    ...openReviewIssues.map((reviewIssue) => 'Ponto em aberto: ' + reviewIssue.detail),
  ].join('\n')
}

const UNKNOWN_FAILURE_REASON = 'unknown error'

@Injectable()
export class ExecuteTaskUseCase implements UseCasePort<ExecuteTaskDTO, TaskExecutionOutputDTO> {
  private readonly logger = new Logger(ExecuteTaskUseCase.name)

  constructor(
    private readonly taskExecutionWorkflow: TaskExecutionWorkflow,
    private readonly startTaskUseCase: StartTaskUseCase,
    private readonly completeTaskUseCase: CompleteTaskUseCase,
    private readonly failTaskUseCase: FailTaskUseCase,
    private readonly taskNotifier: TaskNotifierPort,
    private readonly projects?: ProjectExecutionService,
    private readonly unit?: UnitOfWorkPort,
    private readonly atlas?: AtlasService,
    private readonly findTask?: FindTaskByIdUseCase,
    private readonly journal?: WorkflowJournal,
    private readonly failureLog?: TaskFailureLogService,
    private readonly taskWorkspace?: TaskWorkspacePort,
    private readonly argos?: ArgosService,
    private readonly teamMachine?: TeamMachineService,
  ) {}

  async execute(executeTaskDTO: ExecuteTaskDTO): Promise<TaskExecutionOutputDTO> {
    this.validateRequest(executeTaskDTO)
    const current = await this.findTask?.execute(executeTaskDTO.taskId)
    if (current && [TaskStatusEnum.COMPLETED, TaskStatusEnum.FAILED].includes(current.status))
      return TaskExecutionOutputDTO.stored(current.id, current.result ?? current.failureReason ?? '', current.totalCostUsd, current.reviewApproved)
    let confirmedCardId: string | undefined
    try {
      confirmedCardId = await this.projects?.confirmCard(executeTaskDTO.taskId)
    } catch (error) {
      if (error instanceof ExecutionCanceledError && current) return this.stopCanceledExecution(current, error)
      if (!(error instanceof CardPendingError) && current) {
        await this.projects?.record({
          executionTaskId: current.id,
          stage: Stage.BLOCKED,
          failureReason: 'Verifique o escopo autorizado e a configuração do projeto.',
        })
      }
      throw error
    }
    const taskOutputDTO = current?.status === TaskStatusEnum.RUNNING ? current : await this.startTaskUseCase.execute(executeTaskDTO.taskId)
    const attempt = (await this.failureLog?.countAll(taskOutputDTO.id)) ?? 0
    // A categoria sai da instrução; o conteúdo de um documento não decide a rota. Plano de estudos não é trabalho de projeto.
    const { instruction, studyPlan } = parseRequestEnvelope(taskOutputDTO.request)
    const needsCard = !studyPlan && policies[classifyRequest(instruction)].card
    try {
      if (current?.status === TaskStatusEnum.RUNNING && !confirmedCardId) throw new UncertainStepError()
      if (!confirmedCardId && this.atlas && !needsCard && (await this.atlas.privateContext())(taskOutputDTO.request))
        throw Error('Dados restritos exigem contexto de projeto autorizado')
      if (!confirmedCardId && this.atlas && needsCard) {
        const result = TaskExecutionOutputDTO.stored(
          taskOutputDTO.id,
          await this.atlas.proposeDevelopment(instruction, taskOutputDTO.id, executeTaskDTO.workspacePath),
        )
        await this.completeTask(result)
        await this.notifyRequesterSafely(taskOutputDTO, result.finalMessage)
        return result
      }
      const resuming = current?.status === TaskStatusEnum.RUNNING || Boolean(executeTaskDTO.resumeRequested)
      const reviewRoundLimit = await this.prepareResume(taskOutputDTO, executeTaskDTO, confirmedCardId)
      const taskExecutionOutputDTO = await this.runWorkflow(taskOutputDTO, executeTaskDTO, { confirmedCardId, resuming, attempt, reviewRoundLimit })

      const delivered = await this.notifyRequesterSafely(taskOutputDTO, taskExecutionOutputDTO.finalMessage)
      if (delivered && taskExecutionOutputDTO.awaitingAnswers) await this.markQuestionSentSafely(taskOutputDTO.id)
      await this.sendMessagesSafely(taskOutputDTO, taskExecutionOutputDTO.messages)
      await this.sendAttachmentsSafely(taskOutputDTO, taskExecutionOutputDTO.attachments)
      if (this.argos && this.argos.mode !== ArgosModeEnum.OFF) await this.reviewDelivery(this.argos, taskOutputDTO, taskExecutionOutputDTO, confirmedCardId)
      return taskExecutionOutputDTO
    } catch (error) {
      if (error instanceof ExecutionCanceledError) return this.stopCanceledExecution(taskOutputDTO, error)
      if (error instanceof AgentUsageLimitError) {
        await this.notifyUsageLimitPause(taskOutputDTO, executeTaskDTO, error, confirmedCardId)
        throw error
      }
      if (error instanceof CardPendingError || (error instanceof TransientStepError && (executeTaskDTO.retryCount ?? 0) < 3)) throw error
      const failureKind = classifyTaskFailure(error)
      const taskRetryScheduledError = await this.scheduleAutomaticRetry(taskOutputDTO, error, failureKind, confirmedCardId)
      if (taskRetryScheduledError) throw taskRetryScheduledError
      await this.failTaskSafely(taskOutputDTO.id, error)
      await this.recordFailureSafely(taskOutputDTO.id, error, failureKind, TaskFailureActionEnum.AWAITING_OWNER)
      await this.projects?.record({
        executionTaskId: taskOutputDTO.id,
        stage: Stage.FAILED,
        failureReason: error instanceof UncertainStepError ? error.message : 'Falha durante a execução · ' + describeTaskFailure(failureKind),
        attempt,
      })
      const taskCode = await this.findTaskCode(taskOutputDTO.id, confirmedCardId)
      await this.notifyRequesterSafely(taskOutputDTO, taskCode ? buildAwaitingOwnerText(failureKind, taskCode) : TASK_FAILED_TEXT)
      throw error
    }
  }

  // Cancelada pelo dono: sem nova tentativa e sem aviso de falha. O que a etapa concluída fez fica como está.
  private async stopCanceledExecution(taskOutputDTO: TaskOutputDTO, error: ExecutionCanceledError): Promise<TaskExecutionOutputDTO> {
    this.logger.log({ event: LogEventEnum.TASK_EXECUTION_CANCELED, taskCode: error.taskCode })
    await this.projects?.finishCancellation(taskOutputDTO.id, taskOutputDTO.requesterId)
    try {
      await this.failTaskUseCase.execute({ taskId: taskOutputDTO.id, failureReason: CANCELED_EXECUTION_REASON })
    } catch (failTaskError) {
      this.logger.error({ event: LogEventEnum.TASK_FAILURE_PERSISTENCE_FAILED, error: failTaskError })
    }
    const result = TaskExecutionOutputDTO.stored(taskOutputDTO.id, buildCanceledExecutionText(error.taskCode))
    await this.notifyRequesterSafely(taskOutputDTO, result.finalMessage)
    return result
  }

  // Só execução com diário (cartão confirmado) repete sozinha: as etapas concluídas voltam do diário e só a que falhou roda de novo.
  private async scheduleAutomaticRetry(
    taskOutputDTO: TaskOutputDTO,
    error: unknown,
    failureKind: TaskFailureKindEnum,
    confirmedCardId?: string,
  ): Promise<TaskRetryScheduledError | undefined> {
    if (!this.failureLog || !confirmedCardId || !AUTO_RETRYABLE_FAILURES.has(failureKind)) return undefined
    const previousRetries = await this.failureLog.countAutomaticRetries(taskOutputDTO.id)
    if (previousRetries >= MAX_AUTOMATIC_RETRIES) return undefined
    await this.recordFailureSafely(taskOutputDTO.id, error, failureKind, TaskFailureActionEnum.AUTO_RETRY)
    this.logger.warn({ event: LogEventEnum.TASK_AUTOMATIC_RETRY_SCHEDULED, failureKind, retry: previousRetries + 1, error })
    const taskCode = await this.findTaskCode(taskOutputDTO.id, confirmedCardId)
    await this.notifyRequesterSafely(taskOutputDTO, buildAutomaticRetryText(failureKind, previousRetries + 1, taskCode))
    return new TaskRetryScheduledError(buildAutomaticRetryDelay(previousRetries))
  }

  // Retomada pedida pelo dono: reservas sem resultado (etapa interrompida) saem do diário e, se a revisão tinha esgotado,
  // a conclusão também sai para o loop de correção continuar. Cada revisão esgotada libera mais MAX_REVIEW_ROUNDS rodadas.
  private async prepareResume(taskOutputDTO: TaskOutputDTO, executeTaskDTO: ExecuteTaskDTO, confirmedCardId?: string): Promise<number> {
    const exhaustedReviews = (await this.failureLog?.countByKind(taskOutputDTO.id, TaskFailureKindEnum.REVIEW_EXHAUSTED)) ?? 0
    if (!executeTaskDTO.resumeRequested) return MAX_REVIEW_ROUNDS * (1 + exhaustedReviews)
    await this.journal?.releaseUnfinished(taskOutputDTO.id)
    if (executeTaskDTO.reopenReview) await this.journal?.reopenReview(taskOutputDTO.id)
    const taskCode = await this.findTaskCode(taskOutputDTO.id, confirmedCardId)
    if (taskCode) await this.notifyRequesterSafely(taskOutputDTO, buildResumeStartedText(taskCode, Boolean(executeTaskDTO.reopenReview)))
    return MAX_REVIEW_ROUNDS * (1 + exhaustedReviews)
  }

  private async findTaskCode(taskId: string, confirmedCardId?: string): Promise<string | undefined> {
    const project = await this.projects?.context(taskId, confirmedCardId).catch(() => undefined)
    return project?.taskCode
  }

  // O histórico de falhas é apoio à retomada: se não gravar, a falha original continua sendo tratada.
  private async recordFailureSafely(taskId: string, error: unknown, kind: TaskFailureKindEnum, action: TaskFailureActionEnum): Promise<void> {
    try {
      await this.failureLog?.record({ taskId, nodeKey: findFailedNode(error), kind, action, error })
    } catch (recordError) {
      this.logger.error({ event: LogEventEnum.TASK_FAILURE_PERSISTENCE_FAILED, error: recordError })
    }
  }

  // A tarefa continua RUNNING e o cartão fica onde está: a fila retoma quando o limite libera. Avisa só na primeira pausa.
  private async notifyUsageLimitPause(
    taskOutputDTO: TaskOutputDTO,
    executeTaskDTO: ExecuteTaskDTO,
    usageLimitError: AgentUsageLimitError,
    confirmedCardId?: string,
  ): Promise<void> {
    this.logger.warn({ event: LogEventEnum.TASK_USAGE_LIMIT_PAUSED, resetsAt: usageLimitError.resetsAt?.toISOString() })
    if (executeTaskDTO.pausedForUsageLimit) return
    const project = await this.projects?.context(taskOutputDTO.id, confirmedCardId).catch(() => undefined)
    await this.notifyRequesterSafely(taskOutputDTO, buildUsageLimitPauseText(usageLimitError.resetsAt, new Date(), project?.taskCode))
  }

  private validateRequest(executeTaskDTO: ExecuteTaskDTO): void {
    if (!executeTaskDTO.workspacePath.trim()) {
      throw new DomainException('execute-task', 'invalid payload', 'workspace path is required', ExceptionStatusEnum.BAD_REQUEST)
    }
  }

  private async runWorkflow(
    taskOutputDTO: TaskOutputDTO,
    executeTaskDTO: ExecuteTaskDTO,
    runWorkflowOptions: RunWorkflowOptionsType,
  ): Promise<TaskExecutionOutputDTO> {
    const { confirmedCardId, resuming, attempt, reviewRoundLimit } = runWorkflowOptions
    const startedAt = Date.now()
    const project = await this.projects?.context(taskOutputDTO.id, confirmedCardId)
    if (confirmedCardId && !project) throw Error('Vínculo de execução perdido')
    const narrator = new TaskProgressNarrator((text) => this.notifyRequesterSafely(taskOutputDTO, text, true), project?.taskCode)
    if (project && !resuming) {
      await this.projects?.record({ executionTaskId: taskOutputDTO.id, stage: Stage.STARTED })
      narrator.hold('🚀 Cartão confirmado, execução iniciada.')
    }
    const taskWorkspace = project?.workspacePath ? await this.prepareWorkspaceSafely(project.workspacePath, project.taskCode) : undefined
    let track: ExecutionTrackEnum | undefined
    let round = 0
    let spent = 0
    const account = AgentAccountEnum.PERSONAL
    this.logger.log({ event: LogEventEnum.WORKFLOW_STARTED, message: 'task execution workflow started' })
    const workspacePath = taskWorkspace?.path ?? project?.workspacePath ?? executeTaskDTO.workspacePath
    const correlation = {
      taskId: taskOutputDTO.id,
      projectId: project?.projectId,
      projectAgents: project?.projectAgents,
      policy: project?.policy,
      trelloCardId: project?.trelloCardId,
    }
    const machineTools = project
      ? this.teamMachine?.buildTools({
          correlation,
          projectTaskId: project.projectTaskId,
          workspacePath,
          onNotice: (machineNotice) => narrator.tell(buildMachineNoticeText(machineNotice)),
        })
      : undefined
    const taskExecutionState = await CorrelationContext.run({ ...correlation, projectTools: mergeProjectTools(project?.projectTools, machineTools) }, () =>
      this.taskExecutionWorkflow.run(
        {
          trelloCardId: project?.trelloCardId,
          taskId: taskOutputDTO.id,
          request: [project ? project.request + extractLegacyAnswer(taskOutputDTO.request) : taskOutputDTO.request, project?.context]
            .filter(Boolean)
            .join('\n'),
          workspacePath,
          account,
          readablePaths: project?.readablePaths,
          reviewRoundLimit,
        },
        taskOutputDTO.id,
        async (workflowStep) => {
          let freshStep: boolean | undefined
          if (project) {
            if (project.timeoutMs && Date.now() - startedAt >= project.timeoutMs) throw new Error('Tempo de execução esgotado')
            await this.projects?.checkTokens(project.projectId, taskOutputDTO.id, project.tokenLimit)
            const update = workflowStep.stateUpdate
            spent += update.totalCostUsd ?? 0
            if (project.taskBudget && spent > project.taskBudget) throw new Error('Orçamento da tarefa esgotado')
            const executionTaskId = taskOutputDTO.id
            if (update.executionPlan) {
              track = update.executionPlan.track
              const count = update.executionPlan.blockingQuestions.length
              const recorded = await this.projects?.record({
                executionTaskId,
                stage: count ? Stage.BLOCKED : update.questionRounds ? Stage.ANSWER : Stage.PLANNED,
                resultSummary: count
                  ? update.executionPlan.blockingQuestions.join('\n')
                  : [update.executionPlan.summary, ...(update.questionRounds ? update.executionPlan.steps.map((step) => step.detail) : [])].join('\n'),
                blockingQuestionsCount: count,
                totalCostUsd: count ? spent : undefined,
                handoff: count ? undefined : buildHandoffStep(update.technicalHandoffs?.find((handoff) => handoff.status === HandoffStatusEnum.ANSWERED)),
                details: count ? undefined : update.executionPlan.steps.map((planStep) => planStep.title + ' — ' + planStep.detail),
                askedRequesterId: count ? taskOutputDTO.requesterId : undefined,
              })
              freshStep = recorded === true
              if (!count && project.policy && recorded !== false) await this.projects?.confirmCard(executionTaskId, recorded === true)
            } else if (update.developerReport) {
              const changedFilesCount = update.developerReport.changedFiles.length
              const goesToReview =
                track !== ExecutionTrackEnum.VALIDATION &&
                (changedFilesCount > 0 ||
                  (track !== ExecutionTrackEnum.RESEARCH && track !== ExecutionTrackEnum.TEXT_DELIVERY && track !== ExecutionTrackEnum.VISUAL_ASSET))
              freshStep =
                (await this.projects?.record({
                  executionTaskId,
                  stage: update.developerReport.technicalQuestion ? Stage.QUESTION : Stage.DEVELOPED,
                  reviewRound: round,
                  resultSummary: update.developerReport.technicalQuestion ?? update.developerReport.summary,
                  changedFilesCount,
                  changedFiles: update.developerReport.changedFiles,
                  goesToReview,
                  handoff: buildHandoffStep(update.technicalHandoffs?.find((handoff) => handoff.id === update.pendingHandoffId)),
                })) === true
            } else if (update.reviewVerdict) {
              round = update.reviewRounds ?? round + 1
              // A reprovação final é registrada com o encerramento, sem pedir outra correção.
              if (update.reviewVerdict.approved || round < reviewRoundLimit) {
                const recorded = await this.projects?.record({
                  executionTaskId,
                  stage: update.reviewVerdict.approved ? Stage.REVIEW_APPROVED : Stage.CHANGES_REQUESTED,
                  reviewRound: round,
                  reviewIssuesCount: update.reviewVerdict.issues.length,
                  details: update.reviewVerdict.issues.map((issue) => (issue.file ? issue.file + ': ' : '') + issue.detail),
                })
                freshStep = recorded === true
                if (project.policy && recorded !== false) await this.projects?.confirmCard(executionTaskId, recorded === true)
              }
            } else if (update.documentationReport)
              freshStep =
                (await this.projects?.record({
                  executionTaskId,
                  stage: Stage.DOCUMENTED,
                  resultSummary: update.documentationReport.summary,
                  changedFiles: update.documentationReport.updatedFiles,
                })) === true
          }
          // Na retomada, as etapas já registradas voltam do diário; só a etapa nova gera aviso.
          if (!resuming || freshStep) await this.narrateFinishedStep(taskOutputDTO, workflowStep, narrator, project?.taskCode)
          // A etapa que acabou fica registrada; com cancelamento pedido, a próxima não começa.
          if (project) await this.projects?.validateNotCanceled(taskOutputDTO.id)
        },
        (nodeName, state) => narrator.tell(buildStepStartedText(nodeName, state)),
      ),
    ).finally(() => narrator.flush())
    const taskExecutionOutputDTO = TaskExecutionOutputDTO.fromState(taskExecutionState)
    if (
      !project &&
      this.atlas &&
      requiresProjectCard(taskExecutionState.executionPlan?.track) &&
      !taskExecutionState.developerReport &&
      taskExecutionState.needsProjectPlan
    ) {
      taskExecutionOutputDTO.finalMessage = await this.atlas.proposeDevelopment(parseRequestEnvelope(taskOutputDTO.request).instruction, taskOutputDTO.id)
    }
    // A peça visual vai pelo WhatsApp e não altera o repositório: os arquivos de montagem não viram commit.
    const deliversToRepository = taskExecutionState.executionPlan?.track !== ExecutionTrackEnum.VISUAL_ASSET
    if (project && taskWorkspace && deliversToRepository && !taskExecutionOutputDTO.awaitingAnswers && taskExecutionOutputDTO.reviewApproved !== false)
      taskExecutionOutputDTO.finalMessage += await this.deliverWorkspaceSafely(taskWorkspace, project.taskCode, project.taskTitle)
    if (project) {
      taskExecutionOutputDTO.finalMessage = '[' + project.taskCode + '] ' + taskExecutionOutputDTO.finalMessage
      if (taskExecutionOutputDTO.reviewApproved === false && !taskExecutionOutputDTO.awaitingAnswers)
        taskExecutionOutputDTO.finalMessage += '\n\nSe quiser que eu continue corrigindo, manda "retoma ' + project.taskCode + '".'
      if (!taskExecutionOutputDTO.awaitingAnswers) taskExecutionOutputDTO.finalMessage += '\n\nVersão completa: *detalhes ' + project.taskCode + '*'
      taskExecutionOutputDTO.messages = []
      taskExecutionOutputDTO.attachments = taskExecutionOutputDTO.attachments.filter((attachment) => !attachment.recipientPhone)
    }
    const finish = async () => {
      await this.completeTask(taskExecutionOutputDTO)
      if (project && !taskExecutionOutputDTO.awaitingAnswers) {
        const rejected = taskExecutionOutputDTO.reviewApproved === false
        await this.projects?.record(
          {
            executionTaskId: taskOutputDTO.id,
            stage: rejected ? Stage.FAILED : Stage.COMPLETED,
            resultSummary: rejected ? undefined : taskExecutionOutputDTO.finalMessage,
            details: rejected ? taskExecutionOutputDTO.openReviewIssues.map((issue) => issue.detail) : undefined,
            reviewRoundsExhausted: rejected,
            reviewIssuesCount: taskExecutionOutputDTO.openReviewIssues.length,
            totalCostUsd: taskExecutionOutputDTO.totalCostUsd,
            failureReason: rejected ? 'Limite de revisões atingido com pendências' : undefined,
            attempt,
          },
          taskOutputDTO.requesterId,
        )
        if (rejected)
          await this.failureLog?.record({
            taskId: taskOutputDTO.id,
            kind: TaskFailureKindEnum.REVIEW_EXHAUSTED,
            action: TaskFailureActionEnum.AWAITING_OWNER,
            error: 'Limite de revisões atingido com pendências',
          })
        else await this.failureLog?.resolveAll(taskOutputDTO.id)
      }
    }
    if (this.unit) await this.unit.run(finish)
    else await finish()
    this.logWorkflowFinished(taskExecutionOutputDTO, Date.now() - startedAt)
    return taskExecutionOutputDTO
  }

  // Sem worktree (repositório inválido, git ausente) a tarefa segue no diretório do projeto, como antes: o worktree protege,
  // mas não pode impedir a execução.
  private async prepareWorkspaceSafely(repositoryPath: string, taskCode: string): Promise<TaskWorkspaceType | undefined> {
    try {
      return await this.taskWorkspace?.prepare({ repositoryPath, taskCode })
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.TASK_WORKSPACE_FAILED, message: 'task worktree unavailable, using project directory', error })
      return undefined
    }
  }

  private async deliverWorkspaceSafely(taskWorkspace: TaskWorkspaceType, taskCode: string, title: string): Promise<string> {
    if (!this.taskWorkspace) return ''
    try {
      const taskDelivery = await this.taskWorkspace.deliver(taskWorkspace, { taskCode, title })
      if (!taskDelivery.committed) return ''
      const deliveryText = `\n\nEntregue na branch ${taskDelivery.branch} (commit ${taskDelivery.commitSha}), em ${taskWorkspace.path}.`
      return taskDelivery.selfRepository ? `${deliveryText} Para colocar no ar, responde *sobe ${taskCode}*.` : deliveryText
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.TASK_WORKSPACE_FAILED, message: 'task worktree commit failed', error })
      return `\n\nAs alterações ficaram sem commit em ${taskWorkspace.path} (branch ${taskWorkspace.branch}).`
    }
  }

  // Resposta do Argos no lugar do dono é conteúdo para ele contestar: vai na hora e entra no histórico. O resto é só andamento.
  private async narrateFinishedStep(
    taskOutputDTO: TaskOutputDTO,
    workflowStep: WorkflowStepType<TaskExecutionStateType>,
    narrator: TaskProgressNarrator,
    taskCode?: string,
  ): Promise<void> {
    const advisorText = buildAdvisorText(workflowStep.stateUpdate)
    if (advisorText) await this.notifyRequesterSafely(taskOutputDTO, taskCode ? '[' + taskCode + '] ' + advisorText : advisorText)
    narrator.hold(buildStepFinishedText(workflowStep))
  }

  private logWorkflowFinished(taskExecutionOutputDTO: TaskExecutionOutputDTO, durationMs: number): void {
    this.logger.log({
      event: LogEventEnum.WORKFLOW_FINISHED,
      durationMs,
      awaitingAnswers: taskExecutionOutputDTO.awaitingAnswers,
      reviewApproved: taskExecutionOutputDTO.reviewApproved,
      reviewRounds: taskExecutionOutputDTO.reviewRounds,
      totalCostUsd: taskExecutionOutputDTO.totalCostUsd,
    })
  }

  private async completeTask(taskExecutionOutputDTO: TaskExecutionOutputDTO): Promise<void> {
    await this.completeTaskUseCase.execute({
      taskId: taskExecutionOutputDTO.taskId,
      result: taskExecutionOutputDTO.finalMessage,
      reviewApproved: taskExecutionOutputDTO.reviewApproved,
      totalCostUsd: taskExecutionOutputDTO.totalCostUsd,
    })
  }

  // Falhar ao marcar FAILED não pode esconder o erro original, que é o que o chamador precisa ver.
  private async failTaskSafely(taskId: string, error: unknown): Promise<void> {
    this.logger.error({ event: LogEventEnum.WORKFLOW_FAILED, error })
    try {
      await this.failTaskUseCase.execute({ taskId, failureReason: extractFailureReason(error) })
    } catch (failTaskError) {
      this.logger.error({ event: LogEventEnum.TASK_FAILURE_PERSISTENCE_FAILED, error: failTaskError })
    }
  }

  // A task já está gravada como concluída ou falha: um problema no canal de resposta não muda esse resultado.
  private async notifyRequesterSafely(taskOutputDTO: TaskOutputDTO, text: string, transient = false): Promise<boolean> {
    try {
      const { id: taskId, origin, requesterId } = taskOutputDTO
      await this.taskNotifier.notify({ taskId, origin, requesterId, text, ...(transient ? { transient } : {}) })
      return true
    } catch (error) {
      this.logger.error({ event: LogEventEnum.TASK_NOTIFICATION_FAILED, error })
      return false
    }
  }

  // Depois de tudo entregue: o revisor lê o resultado, não muda a entrega nem reabre a tarefa.
  private async reviewDelivery(
    argos: ArgosService,
    taskOutputDTO: TaskOutputDTO,
    taskExecutionOutputDTO: TaskExecutionOutputDTO,
    confirmedCardId?: string,
  ): Promise<void> {
    const project = await this.projects?.context(taskOutputDTO.id, confirmedCardId).catch(() => undefined)
    await argos.reviewDelivery({
      kind: ArgosSubjectKindEnum.DELIVERY,
      subjectId: taskOutputDTO.id,
      budgetKey: project?.taskCode ?? taskOutputDTO.id,
      author: 'finalizer',
      // Sem contexto confirmado não dá para saber de quem é o conteúdo: trata como profissional e nenhum modelo vê.
      professional: project ? Boolean(project.policy?.professional || project.policy?.confidential) : Boolean(confirmedCardId),
      goal: project?.request ?? parseRequestEnvelope(taskOutputDTO.request).instruction,
      answer: taskExecutionOutputDTO.finalMessage,
      evidence: buildDeliveryEvidence(taskExecutionOutputDTO),
      facts: {
        taskCode: project?.taskCode,
        awaitingHuman: taskExecutionOutputDTO.awaitingAnswers,
        reviewApproved: taskExecutionOutputDTO.reviewApproved,
        changedFiles: taskExecutionOutputDTO.changedFiles.length,
        openReviewIssues: taskExecutionOutputDTO.openReviewIssues.map((reviewIssue) => reviewIssue.detail.slice(0, 200)),
      },
      round: 1,
      previousFollowUps: [],
      previousAnswers: [],
    })
  }

  // A pergunta já foi entregue e a execução já está gravada: falhar aqui só faz o vigia (UnsentQuestionResendService) reenviar a pergunta.
  private async markQuestionSentSafely(taskId: string): Promise<void> {
    try {
      await this.projects?.markQuestionSent(taskId)
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.PROJECT_TRACKING_FAILED, error })
    }
  }

  // Sequencial para os textos chegarem na ordem da lista, antes dos anexos.
  private async sendMessagesSafely(taskOutputDTO: TaskOutputDTO, developerMessages: DeveloperMessageType[]): Promise<void> {
    for (const developerMessage of developerMessages) {
      await this.sendMessageSafely(taskOutputDTO, developerMessage)
    }
  }

  // A falha de um texto não pode impedir os próximos, os anexos nem mudar o resultado da task, que já está concluída.
  private async sendMessageSafely(taskOutputDTO: TaskOutputDTO, developerMessage: DeveloperMessageType): Promise<void> {
    try {
      await this.taskNotifier.notifyMessage({
        taskId: taskOutputDTO.id,
        origin: taskOutputDTO.origin,
        requesterId: taskOutputDTO.requesterId,
        recipientPhone: developerMessage.recipientPhone,
        text: developerMessage.text,
      })
    } catch (error) {
      this.logger.error({ event: LogEventEnum.TASK_MESSAGE_FAILED, error })
    }
  }

  // Sequencial para os PDFs chegarem na ordem da lista.
  private async sendAttachmentsSafely(taskOutputDTO: TaskOutputDTO, developerAttachments: DeveloperAttachmentType[]): Promise<void> {
    for (const developerAttachment of developerAttachments) {
      await this.sendAttachmentSafely(taskOutputDTO, developerAttachment)
    }
  }

  // A falha de um anexo não pode impedir os próximos nem mudar o resultado da task, que já está concluída.
  private async sendAttachmentSafely(taskOutputDTO: TaskOutputDTO, developerAttachment: DeveloperAttachmentType): Promise<void> {
    try {
      await this.taskNotifier.notifyDocument({
        taskId: taskOutputDTO.id,
        origin: taskOutputDTO.origin,
        requesterId: taskOutputDTO.requesterId,
        filePath: developerAttachment.path,
        fileName: developerAttachment.fileName,
        caption: developerAttachment.caption,
        recipientPhone: developerAttachment.recipientPhone,
      })
    } catch (error) {
      this.logger.error({ event: LogEventEnum.TASK_ATTACHMENT_FAILED, error })
    }
  }
}

type ProjectToolsType = CorrelationContextType['projectTools']

function mergeProjectTools(projectTools: ProjectToolsType, machineTools: ProjectToolsType): ProjectToolsType {
  if (!machineTools) return projectTools
  const roles = new Set([...Object.keys(projectTools ?? {}), ...Object.keys(machineTools)])
  return Object.fromEntries([...roles].map((role) => [role, [...(projectTools?.[role] ?? []), ...(machineTools[role] ?? [])]]))
}

function extractFailureReason(error: unknown): string {
  return error instanceof Error ? error.message : UNKNOWN_FAILURE_REASON
}

// O motivo técnico fica só na task (GET /tasks/:taskId): a mensagem ao solicitante não expõe detalhes internos.
const TASK_FAILED_TEXT = 'Poxa, deu um problema no meio do caminho e não consegui terminar o que combinamos. Quer que eu tente de novo?'

// Só o evento registrado sai do workflow: pergunta, decisão, evidência e efeito. O texto passa pela máscara de segredos no registro.
function buildHandoffStep(handoff: TechnicalHandoffType | undefined): ProjectHandoffStepType | undefined {
  if (!handoff) return undefined
  return {
    id: handoff.id,
    question: handoff.question,
    reason: handoff.reason,
    outcome: handoff.answer?.outcome,
    answer: handoff.answer?.answer,
    evidence: handoff.answer?.evidence ?? handoff.evidence,
    effect: handoff.effect,
  }
}
