import { parseRequestEnvelope } from '../../../../shared/agent-kit/domain/request-envelope.js'
import { shortenText } from '../../../../shared/application/text.shortener.js'
import { AsyncLocalStorage } from 'node:async_hooks'
import path from 'node:path'
import { WorkflowJournal } from './workflow-journal.js'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { isValidationPath, Operation, policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import type { WorkflowStepListenerType } from '../../../../shared/agent-kit/application/workflow/base.workflow.js'
import { END, START, StateGraph } from '@langchain/langgraph'
import { Injectable, Logger } from '@nestjs/common'
import type { AgentExecutionResultType, AgentRunContextType } from '../../../../shared/agent-kit/domain/agent-execution.type.js'
import { createAgentNode } from '../../../../shared/agent-kit/application/workflow/agent-node.factory.js'
import { BaseWorkflow, CompiledWorkflowGraphType } from '../../../../shared/agent-kit/application/workflow/base.workflow.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import {
  DeveloperAgent,
  DocumentationAgent,
  ExecutionTrackEnum,
  requiresProjectCard,
  FinalizerAgent,
  LearningPathArchitectAgent,
  ReviewerAgent,
  SupervisorAgent,
} from '../../../agents/index.js'
import type { DocumentationReportType, ReviewIssueType, ReviewVerdictType } from '../../../agents/index.js'
import { ArgosAdvisorService } from '../../../argos/index.js'
import type { AdvisorResolutionType } from '../../../argos/index.js'
import { TeamMachineService } from '../../../machine/index.js'
import { assessDeveloperVerification, buildVerificationNote } from './developer-verification.js'
import { HandoffEffectEnum } from '../../domain/enums/handoff-effect.enum.js'
import { HandoffRejectionEnum } from '../../domain/enums/handoff-rejection.enum.js'
import { HandoffStatusEnum } from '../../domain/enums/handoff-status.enum.js'
import {
  HandoffAgentEnum,
  answerHandoff,
  buildDeveloperStage,
  buildReviewerStage,
  countStageHops,
  extractDeveloperHandoffRequest,
  findClarificationAnswer,
  findCurrentSupervisorAnswer,
  findHandoffById,
  findPendingHandoff,
  findScopeExpansion,
  MAX_HANDOFF_HOPS_PER_STAGE,
  openHandoff,
  rejectHandoff,
  type TechnicalHandoffType,
} from './technical-handoff.js'
import { HandoffOutcomeEnum } from '../../../agents/index.js'
import type { DeveloperReportType, ExecutionPlanType, HandoffAnswerType } from '../../../agents/index.js'
import { WorkspaceSnapshotPort } from '../../domain/ports/workspace-snapshot.port.js'
import { TaskContextPort } from '../../domain/ports/task-context.port.js'
import {
  buildAccessFailureQuestion,
  buildAccessQuestion,
  extractAccessRequest,
  extractAdvisorPaths,
  TaskAccessResolver,
  type AccessRequestType,
  type AccessResolutionType,
} from './task-access.js'
import { TaskExecutionState, TaskExecutionStateType } from './task-execution.state.js'

export const UNTRACKED_DEVELOPMENT = 'O desenvolvimento precisa de um plano aprovado e de um cartão confirmado no Trello.'
export const MAX_REVIEW_ROUNDS = 3
// Entrega confidencial não passa por modelo: o resumo é o do próprio agente, encurtado. O texto inteiro sai em "detalhes CÓDIGO".
const LOCAL_SUMMARY_LIMIT = 500
// Consultas ao Argos por execução: depois disso a dúvida é mesmo do dono.
const MAX_ADVISOR_ROUNDS = 2
// Rodadas em que o sistema resolve falta de acesso do Developer antes de a pergunta ir ao dono.
const MAX_ACCESS_ROUNDS = 2

// Chamado quando a etapa vai mesmo rodar. Etapa que volta pronta do diário não avisa de novo.
export type TaskStepStartListenerType = (nodeName: TaskExecutionNodeEnum, state: TaskExecutionStateType) => Promise<void>

type TaskStepListenersType = { onStep: WorkflowStepListenerType<TaskExecutionStateType>; onStart?: TaskStepStartListenerType }

type TaskExecutionNodeType = (state: TaskExecutionStateType) => Promise<Partial<TaskExecutionStateType>>

export enum TaskExecutionNodeEnum {
  SUPERVISOR = 'supervisor',
  DEVELOPER = 'developer',
  REVIEWER = 'reviewer',
  DOCUMENTATION = 'documentation',
  FINALIZER = 'finalizer',
  LEARNING_PATH_ARCHITECT = 'learning_path_architect',
}

@Injectable()
export class TaskExecutionWorkflow extends BaseWorkflow<TaskExecutionStateType> {
  constructor(
    private readonly supervisorAgent: SupervisorAgent,
    private readonly developerAgent: DeveloperAgent,
    private readonly reviewerAgent: ReviewerAgent,
    private readonly documentationAgent: DocumentationAgent,
    private readonly finalizerAgent: FinalizerAgent,
    private readonly learningPathArchitectAgent: LearningPathArchitectAgent,
    private readonly journal?: WorkflowJournal,
    private readonly workspaceSnapshot?: WorkspaceSnapshotPort,
    private readonly argosAdvisor?: ArgosAdvisorService,
    private readonly teamMachine?: TeamMachineService,
    private readonly taskContext?: TaskContextPort,
  ) {
    super()
  }

  private readonly logger = new Logger(TaskExecutionWorkflow.name)
  private readonly listeners = new AsyncLocalStorage<TaskStepListenersType>()

  // Os avisos saem de dentro da etapa, não do stream do grafo: a próxima só começa depois de a transição ser gravada, os limites
  // conferidos e o aviso anterior enviado.
  override async run(
    input: Partial<TaskExecutionStateType>,
    id: string,
    onStep?: WorkflowStepListenerType<TaskExecutionStateType>,
    onStart?: TaskStepStartListenerType,
  ) {
    if (!onStep) return super.run(input, id)
    return this.listeners.run({ onStep, onStart }, () => super.run(input, id))
  }

  private async callUntracked(node: TaskExecutionNodeEnum, call: TaskExecutionNodeType, state: TaskExecutionStateType) {
    await this.listeners.getStore()?.onStart?.(node, state)
    const stateUpdate = await call(state)
    await this.listeners.getStore()?.onStep({ nodeName: node, stateUpdate })
    return stateUpdate
  }

  private durable(node: TaskExecutionNodeEnum, call: (state: TaskExecutionStateType) => Promise<Partial<TaskExecutionStateType>>) {
    return async (state: TaskExecutionStateType) => {
      const policy = CorrelationContext.get().policy
      if (!this.journal || !state.trelloCardId || !policy) return this.callUntracked(node, call, state)
      const key = [node, state.reviewRounds, state.questionRounds, Boolean(state.developerReport?.technicalQuestion)].join(':')
      const access = policies[policy.operation].access
      const mayWrite =
        node === TaskExecutionNodeEnum.DOCUMENTATION ||
        (node === TaskExecutionNodeEnum.DEVELOPER && (access === 'write' || access === 'docs' || access === 'test' || !!policy.fetch))
      const result = await this.journal.run(state.taskId, key, mayWrite, async () => {
        if (policy.operation === Operation.Management && policy.cardOnly) {
          const summary = 'Cartão confirmado no Trello · ' + state.trelloCardId
          if (node === TaskExecutionNodeEnum.SUPERVISOR)
            return {
              executionPlan: { track: ExecutionTrackEnum.TEXT_DELIVERY, summary, steps: [], affectedPaths: [], acceptanceCriteria: [], blockingQuestions: [] },
              totalCostUsd: 0,
            }
          if (node === TaskExecutionNodeEnum.DEVELOPER) return { developerReport: { summary, changedFiles: [] }, totalCostUsd: 0 }
          return { finalMessage: summary, totalCostUsd: 0 }
        }
        if (node === TaskExecutionNodeEnum.SUPERVISOR && policy.confidential && !policies[policy.operation].technical) {
          const questions =
            policy.operation === Operation.Management
              ? ['Cartão confirmado. O escopo gerencial restrito exige tratamento local. Nenhuma alteração externa adicional foi executada.']
              : ['A prospecção requer dados públicos. Remova informações restritas do escopo.']
          return {
            executionPlan: {
              track: ExecutionTrackEnum.RESEARCH,
              summary: 'Escopo restrito',
              steps: [],
              affectedPaths: [],
              acceptanceCriteria: [],
              blockingQuestions: questions,
            },
            finalMessage: questions[0],
            totalCostUsd: 0,
          }
        }
        if (node === TaskExecutionNodeEnum.FINALIZER && policy.confidential)
          return {
            finalMessage: [
              shortenText(state.developerReport?.summary ?? '', LOCAL_SUMMARY_LIMIT),
              ...extractOpenReviewIssues(state).map((issue) => issue.detail),
              shortenText(state.documentationReport?.summary ?? '', LOCAL_SUMMARY_LIMIT),
              buildStateVerificationNote(state),
            ]
              .filter(Boolean)
              .join('\n'),
            totalCostUsd: 0,
          }
        await this.listeners.getStore()?.onStart?.(node, state)
        const output = await call(state)
        if (output.executionPlan)
          output.executionPlan = {
            ...output.executionPlan,
            track: buildTrackForOperation(policy.operation, access),
          }
        if (isOutsideAuthorizedScope(access, output.developerReport?.changedFiles ?? [])) throw Error('Alteração fora do escopo autorizado')
        return output
      })
      await this.listeners.getStore()?.onStep({ nodeName: node, stateUpdate: result })
      return result
    }
  }

  protected buildGraph(): CompiledWorkflowGraphType<TaskExecutionStateType> {
    return new StateGraph(TaskExecutionState)
      .addNode(
        TaskExecutionNodeEnum.SUPERVISOR,
        this.durable(
          TaskExecutionNodeEnum.SUPERVISOR,
          this.withAdvisor(TaskExecutionNodeEnum.SUPERVISOR, this.withReadingSnapshot(this.withMachine(this.buildSupervisorNode()))),
        ),
      )
      .addNode(
        TaskExecutionNodeEnum.DEVELOPER,
        this.durable(
          TaskExecutionNodeEnum.DEVELOPER,
          this.withAdvisor(
            TaskExecutionNodeEnum.DEVELOPER,
            this.withAccess(this.withCheckedReadings(this.withDeliverables(this.withMachine(this.buildDeveloperNode())))),
          ),
        ),
      )
      .addNode(
        TaskExecutionNodeEnum.REVIEWER,
        this.durable(TaskExecutionNodeEnum.REVIEWER, this.withAdvisor(TaskExecutionNodeEnum.REVIEWER, this.withMachine(this.buildReviewerNode()))),
      )
      .addNode(TaskExecutionNodeEnum.DOCUMENTATION, this.durable(TaskExecutionNodeEnum.DOCUMENTATION, this.withMachine(this.buildDocumentationNode())))
      .addNode(TaskExecutionNodeEnum.FINALIZER, this.durable(TaskExecutionNodeEnum.FINALIZER, this.buildFinalizerNode()))
      .addNode(
        TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT,
        this.durable(TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT, this.buildLearningPathArchitectNode()),
      )
      .addEdge(START, TaskExecutionNodeEnum.SUPERVISOR)
      .addConditionalEdges(TaskExecutionNodeEnum.SUPERVISOR, (state) => routeAfterPlanning(state), [
        TaskExecutionNodeEnum.DEVELOPER,
        TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT,
        END,
      ])
      .addConditionalEdges(TaskExecutionNodeEnum.DEVELOPER, routeAfterDevelopment, [
        TaskExecutionNodeEnum.FINALIZER,
        TaskExecutionNodeEnum.REVIEWER,
        TaskExecutionNodeEnum.SUPERVISOR,
        END,
      ])
      .addConditionalEdges(TaskExecutionNodeEnum.REVIEWER, (state) => routeAfterReview(state), [
        TaskExecutionNodeEnum.DEVELOPER,
        TaskExecutionNodeEnum.DOCUMENTATION,
        TaskExecutionNodeEnum.FINALIZER,
        END,
      ])
      .addEdge(TaskExecutionNodeEnum.DOCUMENTATION, TaskExecutionNodeEnum.FINALIZER)
      .addEdge(TaskExecutionNodeEnum.FINALIZER, END)
      .addEdge(TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT, END)
      .compile()
  }

  // Antes de a pergunta parar a tarefa, o Argos tenta responder a parte técnica. Resolvida, o mesmo agente continua com a resposta
  // (no desacordo da revisão, quem continua é o Developer). O que sobrar vai para o dono com o que o Argos apurou.
  private withAdvisor(nodeName: TaskExecutionNodeEnum, node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      const update = await node(state)
      const blockedPlan = update.executionPlan
      if (!this.argosAdvisor || !blockedPlan?.blockingQuestions.length || !state.trelloCardId || state.advisorRounds >= MAX_ADVISOR_ROUNDS) return update
      // Autorizar comando é só do dono: o Argos nem é consultado.
      const advice = await this.argosAdvisor.advise({
        taskId: state.taskId,
        workspacePath: state.workspacePath,
        readablePaths: state.readablePaths ?? [],
        request: withAdvisorAnswers(state.request, state),
        planSummary: blockedPlan.summary,
        askedBy: nodeName,
        questions: blockedPlan.blockingQuestions,
      })
      if (!advice) return update
      const advisorRounds = state.advisorRounds + 1
      const totalCostUsd = (update.totalCostUsd ?? 0) + advice.costUsd
      if (advice.pending.length) {
        const duringExecution = nodeName !== TaskExecutionNodeEnum.SUPERVISOR || state.questionRounds > 0
        return {
          ...update,
          executionPlan: { ...blockedPlan, blockingQuestions: advice.pending },
          ...buildQuestionsMessage(advice.pending, duringExecution),
          advisorAnswers: advice.resolved,
          advisorRounds,
          totalCostUsd,
        }
      }
      if (nodeName === TaskExecutionNodeEnum.REVIEWER) {
        const { executionPlan: _blockedPlan, finalMessage: _question, ...reviewUpdate } = update
        return { ...reviewUpdate, advisorAnswers: advice.resolved, advisorRounds, totalCostUsd }
      }
      const accessGrants = await this.importAdvisorPaths(state, advice.resolved)
      const continued = await node({
        ...state,
        advisorAnswers: [...state.advisorAnswers, ...advice.resolved],
        accessGrants: [...state.accessGrants, ...accessGrants],
      })
      return {
        ...continued,
        ...mergeDeveloperWork(update, continued),
        accessGrants,
        advisorAnswers: advice.resolved,
        advisorRounds,
        totalCostUsd: totalCostUsd + (continued.totalCostUsd ?? 0),
      }
    }
  }

  // Falta de acesso não vai ao dono: o sistema copia os arquivos ou pede ao Hermes e o Developer roda de novo com o resultado.
  // Só quando o sistema não consegue (ou esgota as rodadas) a pergunta segue, com o que foi tentado.
  private withAccess(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      let update = await node(state)
      let current = state
      const accessGrants: string[] = []
      let totalCostUsd = update.totalCostUsd ?? 0
      let accessRequest = extractAccessRequest(update.developerReport)
      while (accessRequest && current.trelloCardId && current.executionPlan && current.accessRounds < MAX_ACCESS_ROUNDS) {
        const accessResolution = await this.resolveAccessSafely(current, accessRequest)
        current = { ...current, accessRounds: current.accessRounds + 1 }
        if (!accessResolution.granted)
          return {
            ...update,
            ...buildBlockedQuestion(buildAccessFailureQuestion(accessRequest, accessResolution.note), current.executionPlan as ExecutionPlanType),
            accessGrants,
            accessRounds: current.accessRounds,
            totalCostUsd,
          }
        accessGrants.push(accessResolution.note)
        current = { ...current, accessGrants: [...current.accessGrants, accessResolution.note] }
        const continued = await node(current)
        totalCostUsd += continued.totalCostUsd ?? 0
        update = { ...continued, ...mergeDeveloperWork(update, continued) }
        accessRequest = extractAccessRequest(update.developerReport)
      }
      return { ...update, accessGrants, accessRounds: current.accessRounds, totalCostUsd }
    }
  }

  private async resolveAccessSafely(state: TaskExecutionStateType, accessRequest: AccessRequestType): Promise<AccessResolutionType> {
    try {
      const accessResolution = await new TaskAccessResolver(this.taskContext).resolve({
        workspacePath: state.workspacePath,
        readablePaths: state.readablePaths ?? [],
        role: TaskExecutionNodeEnum.DEVELOPER,
        accessRequest,
      })
      this.logger.log({
        event: LogEventEnum.TASK_ACCESS_RESOLVED,
        granted: accessResolution.granted,
        paths: accessRequest.paths.length,
        commands: accessRequest.commands.length,
      })
      return accessResolution
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.TASK_ACCESS_FAILED, error })
      return { granted: false, note: 'A tentativa do sistema falhou.' }
    }
  }

  private async importAdvisorPaths(state: TaskExecutionStateType, advisorResolutions: AdvisorResolutionType[]): Promise<string[]> {
    const paths = extractAdvisorPaths(advisorResolutions, state.workspacePath)
    if (!paths.length || !this.taskContext) return []
    const accessResolution = await this.resolveAccessSafely(state, { reason: 'Arquivos citados pelo Argos', paths, commands: [] })
    return accessResolution.granted ? [accessResolution.note] : []
  }

  // Peça visual montada na pasta da tarefa (logo original aplicado pelo Hermes): a arte final vai ao WhatsApp no lugar da gerada.
  // A pasta da tarefa não está entre as que o WhatsApp envia; a cópia vai para a pasta das imagens geradas.
  private withDeliverables(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      const update = await node(state)
      const developerReport = update.developerReport
      const finalArt = extractFinalArt(developerReport)
      if (!developerReport || !finalArt.length || !this.taskContext) return update
      const exported = await this.taskContext
        .exportDeliverables({ workspacePath: state.workspacePath, paths: finalArt, executionTaskId: state.taskId })
        .catch((error: unknown) => {
          this.logger.warn({ event: LogEventEnum.TASK_ACCESS_FAILED, message: 'final art export failed', error })
          return []
        })
      if (!exported.length) return update
      return { ...update, developerReport: { ...developerReport, attachments: buildFinalArtAttachments(exported, developerReport) } }
    }
  }

  // O gasto do Hermes entra no total da etapa que pediu.
  private withMachine(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      const update = await node(state)
      if (!this.teamMachine || !state.trelloCardId) return update
      const totalCostUsd = (update.totalCostUsd ?? 0) + this.teamMachine.takeCost(state.taskId)
      return { ...update, totalCostUsd }
    }
  }

  // O Supervisor já leu os arquivos do plano. O hash deles vai junto com o plano para o Developer saber o que mudou.
  private withReadingSnapshot(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      const update = await node(state)
      const readingPaths = update.executionPlan?.readings?.map((reading) => reading.path) ?? []
      if (!readingPaths.length || !this.workspaceSnapshot || !state.workspacePath) return update
      return { ...update, readingSnapshot: await this.workspaceSnapshot.fingerprint(state.workspacePath, readingPaths) }
    }
  }

  private withCheckedReadings(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => node({ ...state, supervisorReadings: await this.checkReadings(state) })
  }

  private async checkReadings(state: TaskExecutionStateType) {
    const readings = state.executionPlan?.readings ?? []
    if (!readings.length || !this.workspaceSnapshot || !state.workspacePath || !state.readingSnapshot) return readings
    const current = await this.workspaceSnapshot.fingerprint(
      state.workspacePath,
      readings.map((reading) => reading.path),
    )
    return readings.map((reading) => ({ ...reading, changedSincePlan: isReadingChanged(state.readingSnapshot, current, reading.path) }))
  }

  private buildSupervisorNode() {
    return createAgentNode({
      agent: this.supervisorAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => ({ request: withAdvisorAnswers(buildSupervisorRequest(state), state) }),
      mapOutput: (result, state) => {
        const pendingHandoff = findPendingHandoff(state)
        const followUp = pendingHandoff?.to === HandoffAgentEnum.SUPERVISOR
        const track = followUp ? state.executionPlan?.track : parseRequestEnvelope(state.request).studyPlan ? ExecutionTrackEnum.LEARNING_ROADMAP : undefined
        const plan = track ? { ...result.output, track } : result.output
        if (followUp) return buildSupervisorAnswerUpdate(pendingHandoff, plan, result, state)
        if (requiresProjectCard(plan.track) && !state.trelloCardId && !plan.blockingQuestions.length) {
          return {
            needsProjectPlan: true,
            executionPlan: { ...plan, blockingQuestions: [UNTRACKED_DEVELOPMENT] },
            totalCostUsd: result.costUsd,
            finalMessage: UNTRACKED_DEVELOPMENT,
          }
        }
        return {
          needsProjectPlan: false,
          executionPlan: plan,
          planVersion: state.planVersion + 1,
          questionRounds: state.questionRounds,
          totalCostUsd: result.costUsd,
          ...buildQuestionsMessage(plan.blockingQuestions),
        }
      },
    })
  }

  private buildDeveloperNode() {
    return createAgentNode({
      agent: this.developerAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => ({
        request: withAdvisorAnswers(state.request, state),
        executionPlan: requireStateField(state.executionPlan, 'executionPlan'),
        reviewIssues: state.reviewVerdict?.issues ?? [],
        supervisorReadings: state.supervisorReadings,
        supervisorAnswer: buildAnswerForRequester(findCurrentSupervisorAnswer(state)),
        reviewerQuestion: findPendingHandoff(state)?.to === HandoffAgentEnum.DEVELOPER ? findPendingHandoff(state) : undefined,
      }),
      mapOutput: (result, state) => buildDeveloperUpdate(withGeneratedAttachments(result), result.executionId, result.costUsd, state),
    })
  }

  private buildReviewerNode() {
    return createAgentNode({
      agent: this.reviewerAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => {
        const developerReport = requireStateField(state.developerReport, 'developerReport')
        return {
          request: withAdvisorAnswers(state.request, state),
          executionPlan: requireStateField(state.executionPlan, 'executionPlan'),
          developerSummary: developerReport.summary,
          changedFiles: developerReport.changedFiles,
          developerVerification: developerReport.verification,
          reviewResponses: developerReport.reviewResponses,
          clarificationAnswer: buildAnswerForRequester(findClarificationAnswer(state)),
        }
      },
      mapOutput: (result, state) => ({
        reviewVerdict: result.output,
        reviewRounds: state.reviewRounds + 1,
        totalCostUsd: result.costUsd,
        ...buildDisputeQuestion(result.output, state),
        ...buildReviewerClarification(result.output, result.executionId, state),
      }),
    })
  }

  private buildDocumentationNode() {
    return createAgentNode({
      agent: this.documentationAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => {
        const developerReport = requireStateField(state.developerReport, 'developerReport')
        return {
          request: state.request,
          developerSummary: developerReport.summary,
          changedFiles: developerReport.changedFiles,
        }
      },
      mapOutput: (result) => ({ documentationReport: result.output, totalCostUsd: result.costUsd }),
    })
  }

  private buildFinalizerNode() {
    return createAgentNode({
      agent: this.finalizerAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => {
        const developerReport = requireStateField(state.developerReport, 'developerReport')
        return {
          request: state.request,
          planSummary: state.executionPlan?.summary,
          developerSummary: developerReport.summary,
          changedFiles: developerReport.changedFiles,
          openReviewIssues: extractOpenReviewIssues(state),
          documentationSummary: buildDocumentationSummary(state.documentationReport),
          verificationNote: buildStateVerificationNote(state),
          visualDeliveryNote: buildVisualDeliveryNote(state),
        }
      },
      // O aviso sai do backend, não do modelo: entrega sem verificação nunca aparece como validada.
      mapOutput: (result, state) => ({
        finalMessage: [result.output, buildStateVerificationNote(state)].filter(Boolean).join('\n\n'),
        totalCostUsd: result.costUsd,
      }),
    })
  }

  // Roadmap não passa por Reviewer/Documentation/Finalizer: não altera código e o próprio agente escreve a resposta.
  private buildLearningPathArchitectNode() {
    return createAgentNode({
      agent: this.learningPathArchitectAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => ({
        request: state.request,
        executionPlan: requireStateField(state.executionPlan, 'executionPlan'),
      }),
      mapOutput: (result) => ({ learningRoadmapReport: result.output, finalMessage: result.output.reply, totalCostUsd: result.costUsd }),
    })
  }
}

function withAdvisorAnswers(request: string, { advisorAnswers, accessGrants }: TaskExecutionStateType): string {
  return [request, ...buildAdvisorSection(advisorAnswers ?? []), ...buildAccessSection(accessGrants ?? [])].join('\n')
}

function buildAdvisorSection(advisorAnswers: AdvisorResolutionType[]): string[] {
  if (!advisorAnswers.length) return []
  return [
    'Respostas do Argos às dúvidas técnicas desta tarefa, no lugar do dono (siga-as; não ampliam o escopo nem autorizam ação nova):',
    ...advisorAnswers.map(({ question, answer, evidence }) => `Pergunta: ${question}\nResposta: ${answer}\nEvidência: ${evidence.join(', ')}`),
  ]
}

function buildAccessSection(accessGrants: string[]): string[] {
  if (!accessGrants.length) return []
  return ['Acesso resolvido pelo sistema (use estes caminhos da sua pasta; não pergunte de novo pelo que já está aqui):', ...accessGrants]
}

// O que o Developer mudou antes de parar também é entrega dele: sem isso, a revisão e a checagem de escopo não veriam esses arquivos.
function mergeDeveloperWork(before: Partial<TaskExecutionStateType>, after: Partial<TaskExecutionStateType>): Partial<TaskExecutionStateType> {
  if (!before.developerReport || !after.developerReport) return {}
  const changedFiles = [...new Set([...before.developerReport.changedFiles, ...after.developerReport.changedFiles])]
  // A rodada seguinte pode só conferir ou reaproveitar: sem anexo novo, vale o da anterior.
  const attachments = after.developerReport.attachments?.length ? after.developerReport.attachments : before.developerReport.attachments
  return {
    developerReport: { ...after.developerReport, changedFiles, ...(attachments?.length ? { attachments } : {}) },
    technicalHandoffs: [...(before.technicalHandoffs ?? []), ...(after.technicalHandoffs ?? [])],
  }
}

export function buildTrackForOperation(operation: Operation, access: string): ExecutionTrackEnum {
  if (operation === Operation.VisualAsset) return ExecutionTrackEnum.VISUAL_ASSET
  if (access === 'write' || access === 'docs') return ExecutionTrackEnum.DEVELOPMENT
  if (access === 'test') return ExecutionTrackEnum.VALIDATION
  return ExecutionTrackEnum.RESEARCH
}

function isOutsideAuthorizedScope(access: string, changedFiles: string[]): boolean {
  if (!changedFiles.length || access === 'write' || access === 'docs') return false
  if (access === 'test') return changedFiles.some((changedFile) => !isValidationPath(changedFile))
  return true
}

function routeAfterPlanning(state: TaskExecutionStateType): TaskExecutionNodeEnum.DEVELOPER | TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT | typeof END {
  if (hasBlockingQuestions(state) || (requiresProjectCard(state.executionPlan?.track) && !state.trelloCardId)) return END
  if (state.executionPlan?.track === ExecutionTrackEnum.LEARNING_ROADMAP) return TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT
  return TaskExecutionNodeEnum.DEVELOPER
}

function routeAfterDevelopment(state: TaskExecutionStateType): TaskExecutionNodeEnum | typeof END {
  if (hasBlockingQuestions(state)) return END
  if (findPendingHandoff(state)?.to === HandoffAgentEnum.SUPERVISOR) return TaskExecutionNodeEnum.SUPERVISOR
  const track = state.executionPlan?.track
  const skipsCodeReview = track === ExecutionTrackEnum.TEXT_DELIVERY || track === ExecutionTrackEnum.RESEARCH || track === ExecutionTrackEnum.VISUAL_ASSET
  if (!state.trelloCardId && state.developerReport?.changedFiles.length) throw new Error(UNTRACKED_DEVELOPMENT)
  // A validação só grava o relatório e os arquivos de teste (garantido pelo hook e pelo journal): não há código para revisar nem documentar.
  if (track === ExecutionTrackEnum.VALIDATION) return TaskExecutionNodeEnum.FINALIZER
  if (skipsCodeReview && state.developerReport?.changedFiles.length === 0) return TaskExecutionNodeEnum.FINALIZER
  return TaskExecutionNodeEnum.REVIEWER
}

function routeAfterReview(state: TaskExecutionStateType): TaskExecutionNodeEnum | typeof END {
  if (hasBlockingQuestions(state)) return END
  if (isReviewApproved(state)) return TaskExecutionNodeEnum.DOCUMENTATION
  if (state.reviewRounds >= (state.reviewRoundLimit ?? MAX_REVIEW_ROUNDS)) return TaskExecutionNodeEnum.FINALIZER
  return TaskExecutionNodeEnum.DEVELOPER
}

export function hasBlockingQuestions(state: TaskExecutionStateType): boolean {
  return (state.executionPlan?.blockingQuestions ?? []).length > 0
}

function buildQuestionsMessage(blockingQuestions: string[], duringExecution = false): Pick<TaskExecutionStateType, 'finalMessage'> | Record<string, never> {
  if (blockingQuestions.length === 0) return {}
  const questionLines = blockingQuestions.map((blockingQuestion) => `- ${blockingQuestion}`).join('\n')
  const opening = duringExecution ? 'Parei no meio da execução porque preciso de uma decisão sua:' : 'Antes de mexer no código, preciso que você me responda:'
  return { finalMessage: `${opening}\n${questionLines}` }
}

// Dúvidas técnicas ficam entre Developer e Supervisor até MAX_HANDOFF_HOPS_PER_STAGE por etapa. Passou disso, a dúvida vira uma única
// decisão do dono (bloqueio), em vez de falha genérica ou de mais um aviso de plano.
function buildBlockedQuestion(question: string, executionPlan: ExecutionPlanType): Pick<TaskExecutionStateType, 'executionPlan' | 'finalMessage'> {
  return { executionPlan: { ...executionPlan, blockingQuestions: [question] }, finalMessage: buildQuestionsMessage([question], true).finalMessage ?? '' }
}

// Mesma pergunta, mesma etapa, já respondida (ou recusada): não há segunda consulta. O registro original fica como a única
// resposta efetiva e o dono recebe a decisão com o que já foi respondido.
function buildRepeatedQuestion(repeatedHandoff: TechnicalHandoffType, executionPlan: ExecutionPlanType) {
  const earlierAnswer = repeatedHandoff.answer ? ` Resposta já dada: ${repeatedHandoff.answer.answer}` : ''
  return buildBlockedQuestion(`A dúvida voltou depois de tratada: ${repeatedHandoff.question}.${earlierAnswer} Como sigo?`, executionPlan)
}

// Uma única pergunta ao dono: o problema e, quando houver, cada alternativa com o efeito.
function buildDecisionRequest(handoffAnswer: HandoffAnswerType): string {
  const alternatives = handoffAnswer.alternatives ?? []
  if (!alternatives.length) return handoffAnswer.answer
  return [handoffAnswer.answer, 'Opções:', ...alternatives.map((alternative) => `  • ${alternative.option}: ${alternative.effect}`)].join('\n')
}

// Resposta que amplia os caminhos aprovados volta ao controle de escopo: nada roda até um plano revisado ser aprovado.
function buildScopedAnswer(handoffAnswer: HandoffAnswerType, previousPlan: ExecutionPlanType | undefined, nextPlan: ExecutionPlanType): HandoffAnswerType {
  const newPaths = findScopeExpansion(previousPlan, nextPlan)
  if (!newPaths.length || handoffAnswer.outcome === HandoffOutcomeEnum.NEEDS_INTERVENTION) return handoffAnswer
  return {
    ...handoffAnswer,
    outcome: HandoffOutcomeEnum.NEEDS_INTERVENTION,
    answer: `A resposta técnica sai do escopo aprovado (${newPaths.join(', ')}). Preciso de um plano revisado e da sua aprovação antes de continuar.`,
    alternatives: [
      { option: 'Revisar o plano com os novos caminhos', effect: 'o Atlas monta a revisão e nada roda até você aprovar' },
      { option: 'Manter o escopo atual', effect: 'retomo a tarefa só nos caminhos já aprovados, sem a mudança sugerida' },
    ],
  }
}

function buildSupervisorRequest(state: TaskExecutionStateType): string {
  const pendingHandoff = findPendingHandoff(state)
  if (pendingHandoff?.to !== HandoffAgentEnum.SUPERVISOR) return state.request
  return [
    state.request,
    `Transferência ${pendingHandoff.id} do Developer (sem autorização adicional). Responda em handoffAnswer e nos passos do plano. Preserve o escopo aprovado.`,
    `Motivo: ${pendingHandoff.reason}`,
    `Pergunta: ${pendingHandoff.question}`,
    ...pendingHandoff.evidence.map((evidence) => `Evidência: ${evidence}`),
  ].join('\n')
}

// Resposta sem handoffAnswer (Supervisor antigo, diário anterior à RM-024) conta como decisão: o plano ajustado é a resposta.
function buildSupervisorAnswerUpdate(
  pendingHandoff: TechnicalHandoffType,
  plan: ExecutionPlanType,
  result: { executionId: string; costUsd: number },
  state: TaskExecutionStateType,
): Partial<TaskExecutionStateType> {
  const planVersion = state.planVersion + 1
  const handoffAnswer = buildScopedAnswer(
    plan.handoffAnswer ?? { outcome: HandoffOutcomeEnum.DECISION, answer: plan.summary, evidence: [] },
    state.executionPlan,
    plan,
  )
  const answeredHandoff = answerHandoff(pendingHandoff, handoffAnswer, { executionId: result.executionId, planVersion, costUsd: result.costUsd })
  const intervention =
    answeredHandoff.effect === HandoffEffectEnum.BLOCKED_FOR_OWNER ? buildBlockedQuestion(buildDecisionRequest(handoffAnswer), plan) : undefined
  return {
    needsProjectPlan: false,
    executionPlan: intervention?.executionPlan ?? plan,
    planVersion,
    questionRounds: state.questionRounds + 1,
    pendingHandoffId: undefined,
    technicalHandoffs: [answeredHandoff],
    totalCostUsd: result.costUsd,
    ...(intervention ? { finalMessage: intervention.finalMessage } : buildQuestionsMessage(plan.blockingQuestions, true)),
  }
}

function extractFinalArt(developerReport: DeveloperReportType | undefined): string[] {
  const finalArt = developerReport && 'finalArt' in developerReport ? developerReport.finalArt : undefined
  return Array.isArray(finalArt) ? finalArt.filter((item): item is string => typeof item === 'string') : []
}

function buildFinalArtAttachments(exported: string[], developerReport: DeveloperReportType): DeveloperReportType['attachments'] {
  const caption = 'caption' in developerReport && typeof developerReport.caption === 'string' ? developerReport.caption : undefined
  return exported.map((filePath, index) => ({ path: filePath, fileName: path.basename(filePath), ...(index === 0 && caption ? { caption } : {}) }))
}

// O plano pode pedir arquivos que a peça visual não grava: o Finalizer recebe o que o sistema vai enviar de fato e não cobra o resto.
export function buildVisualDeliveryNote({ executionPlan, developerReport }: Pick<TaskExecutionStateType, 'executionPlan' | 'developerReport'>): string | undefined {
  if (executionPlan?.track !== ExecutionTrackEnum.VISUAL_ASSET) return undefined
  const fileNames = developerReport?.attachments?.map((attachment) => attachment.fileName ?? path.basename(attachment.path)) ?? []
  if (!fileNames.length) return 'Nenhuma imagem será enviada: a arte não foi encontrada. Diga isso em "Falta" e não afirme que a arte foi entregue.'
  const caption = developerReport && 'caption' in developerReport && typeof developerReport.caption === 'string' ? developerReport.caption : undefined
  return [
    `O sistema envia junto com a sua mensagem: ${fileNames.join(', ')}.`,
    ...(caption ? [`Legenda que acompanha a imagem: ${caption}`] : []),
    'Pasta de entrega, publicacao.md e commit não fazem parte da peça visual, mesmo que o plano cite: não são pendência.',
    'A arte não leva nome de outras marcas: "chat", "mensagens" ou "conversa" no lugar de WhatsApp é o esperado, não erro.',
  ].join('\n')
}

// Imagem gerada pelo runtime (peça visual) vira anexo do relatório: o envio pelo WhatsApp já trata foto e legenda.
export function withGeneratedAttachments({ output, generatedFiles }: AgentExecutionResultType<DeveloperReportType>): DeveloperReportType {
  if (!generatedFiles?.length) return output
  const caption = 'caption' in output && typeof output.caption === 'string' ? output.caption : undefined
  const generated = generatedFiles.map((filePath, index) => ({
    path: filePath,
    fileName: path.basename(filePath),
    ...(index === 0 && caption ? { caption } : {}),
  }))
  return { ...output, attachments: [...(output.attachments ?? []), ...generated] }
}

function buildDeveloperUpdate(
  developerReport: DeveloperReportType,
  executionId: string,
  costUsd: number,
  state: TaskExecutionStateType,
): Partial<TaskExecutionStateType> {
  const answeredClarification = buildClarificationAnswer(developerReport, executionId, state)
  const handoffRequest = extractDeveloperHandoffRequest(developerReport)
  const base = { totalCostUsd: costUsd, pendingHandoffId: undefined, technicalHandoffs: answeredClarification ? [answeredClarification] : [] }
  const ownerQuestion = developerReport.ownerDecision ?? buildPendingAccessQuestion(developerReport)
  if (ownerQuestion && state.executionPlan)
    return {
      ...base,
      developerReport: { ...developerReport, technicalQuestion: undefined },
      ...buildBlockedQuestion(ownerQuestion, state.executionPlan),
    }
  if (!handoffRequest) return { ...base, developerReport: { ...developerReport, technicalQuestion: undefined } }
  const stage = buildDeveloperStage(state)
  const remainingHops = MAX_HANDOFF_HOPS_PER_STAGE - countStageHops(state, HandoffAgentEnum.DEVELOPER, stage)
  const openedHandoff = openHandoff({ request: handoffRequest, from: HandoffAgentEnum.DEVELOPER, stage, executionId, remainingHops }, state)
  const repeatedHandoff = findHandoffById(state, openedHandoff.id)
  if (repeatedHandoff && state.executionPlan)
    return { ...base, developerReport: { ...developerReport, technicalQuestion: undefined }, ...buildRepeatedQuestion(repeatedHandoff, state.executionPlan) }
  const handoff =
    openedHandoff.status === HandoffStatusEnum.PENDING && remainingHops <= 0 ? rejectHandoff(openedHandoff, HandoffRejectionEnum.HOP_LIMIT) : openedHandoff
  const technicalHandoffs = [...base.technicalHandoffs, handoff]
  if (handoff.status !== HandoffStatusEnum.PENDING && state.executionPlan) {
    return {
      ...base,
      technicalHandoffs,
      developerReport: { ...developerReport, technicalQuestion: handoff.question },
      ...buildBlockedQuestion(handoff.question, state.executionPlan),
    }
  }
  // A pergunta aceita fica também no campo legado: avisos de andamento e registro da demanda continuam lendo technicalQuestion.
  return { ...base, technicalHandoffs, pendingHandoffId: handoff.id, developerReport: { ...developerReport, technicalQuestion: handoff.question } }
}

// Pedido de acesso sem pergunta ao dono também para a etapa: o withAccess resolve antes; se não resolver, a pergunta é esta.
function buildPendingAccessQuestion(developerReport: DeveloperReportType): string | undefined {
  const accessRequest = extractAccessRequest(developerReport)
  return accessRequest ? buildAccessQuestion(accessRequest) : undefined
}

// O Developer respondeu à pergunta do Reviewer; sem handoffAnswer, a resposta é registrada como evidência insuficiente.
function buildClarificationAnswer(developerReport: DeveloperReportType, executionId: string, state: TaskExecutionStateType): TechnicalHandoffType | undefined {
  const pendingHandoff = findPendingHandoff(state)
  if (pendingHandoff?.to !== HandoffAgentEnum.DEVELOPER) return undefined
  const handoffAnswer = developerReport.handoffAnswer ?? {
    outcome: HandoffOutcomeEnum.INSUFFICIENT_EVIDENCE,
    answer: 'O Developer não respondeu à pergunta.',
    evidence: [],
  }
  return answerHandoff(pendingHandoff, handoffAnswer, { executionId, planVersion: state.planVersion })
}

// O esclarecimento acompanha a reprovação: aprovado, não há o que perguntar. Rota proibida é descartada e o veredito segue.
function buildReviewerClarification(reviewVerdict: ReviewVerdictType, executionId: string, state: TaskExecutionStateType): Partial<TaskExecutionStateType> {
  if (!reviewVerdict.clarification || reviewVerdict.approved) return {}
  const remainingHops = (state.reviewRoundLimit ?? MAX_REVIEW_ROUNDS) - state.reviewRounds - 1
  const handoff = openHandoff(
    { request: reviewVerdict.clarification, from: HandoffAgentEnum.REVIEWER, stage: buildReviewerStage(state.reviewRounds + 1), executionId, remainingHops },
    state,
  )
  return { technicalHandoffs: [handoff], pendingHandoffId: handoff.status === HandoffStatusEnum.PENDING ? handoff.id : undefined }
}

function buildAnswerForRequester(handoff: TechnicalHandoffType | undefined) {
  if (!handoff?.answer) return undefined
  return { question: handoff.question, outcome: handoff.answer.outcome, answer: handoff.answer.answer, evidence: handoff.answer.evidence }
}

// O Developer contestou com evidência e o Reviewer manteve o ponto no mesmo arquivo: mais rodadas só gastariam orçamento.
// A divergência vira uma pergunta objetiva ao responsável técnico, com as duas posições.
function buildDisputeQuestion(
  reviewVerdict: ReviewVerdictType,
  state: TaskExecutionStateType,
): Partial<Pick<TaskExecutionStateType, 'executionPlan' | 'finalMessage'>> {
  const disputedResponses = (state.developerReport?.reviewResponses ?? []).filter((reviewResponse) => reviewResponse.decision === 'disputed')
  const persistingIssues = reviewVerdict.approved
    ? []
    : reviewVerdict.issues.filter((reviewIssue) => disputedResponses.some((reviewResponse) => reviewResponse.file === reviewIssue.file))
  if (!persistingIssues.length || !state.executionPlan) return {}
  const positions = persistingIssues.flatMap((reviewIssue) => {
    const reviewResponse = disputedResponses.find((disputedResponse) => disputedResponse.file === reviewIssue.file)
    const alternative = reviewResponse?.alternative ? ` Alternativa proposta: ${reviewResponse.alternative}` : ''
    return [`${reviewIssue.file} · Reviewer: ${reviewIssue.detail}`, `${reviewIssue.file} · Developer: ${reviewResponse?.evidence ?? ''}${alternative}`]
  })
  const question = ['Developer e Reviewer não chegaram a acordo. Qual caminho sigo: o do Reviewer, o do Developer ou outro?', ...positions].join('\n')
  return { executionPlan: { ...state.executionPlan, blockingQuestions: [question] }, ...buildQuestionsMessage([question], true) }
}

function buildStateVerificationNote(state: TaskExecutionStateType): string | undefined {
  return buildVerificationNote(assessDeveloperVerification(state.developerReport, state.executionPlan))
}

export function extractOpenReviewIssues(state: TaskExecutionStateType): ReviewIssueType[] {
  if (isReviewApproved(state)) return []
  return state.reviewVerdict?.issues ?? []
}

function isReviewApproved(state: TaskExecutionStateType): boolean {
  return state.reviewVerdict?.approved ?? false
}

// No caminho de task esses campos já foram preenchidos pelos nós anteriores; a ausência indica grafo mal montado.
function requireStateField<Value>(value: Value | undefined, field: string): Value {
  if (value === undefined) {
    throw new DomainException('task-execution-workflow', 'invalid state', `${field} is missing`, ExceptionStatusEnum.INTERNAL)
  }
  return value
}

function buildAgentContext(state: TaskExecutionStateType): AgentRunContextType {
  return { taskId: state.taskId, workspacePath: state.workspacePath }
}

// Proposta de decisão técnica vai para a mensagem final como pergunta ao dono; o registro só acontece no repositório autorizado.
function buildDocumentationSummary(documentationReport: DocumentationReportType | undefined): string {
  if (!documentationReport) return 'Sem documentação para atualizar.'
  const decisionProposals = documentationReport.decisionProposals ?? []
  if (!decisionProposals.length) return documentationReport.summary
  return [
    documentationReport.summary,
    'Decisões técnicas para você decidir se registra:',
    ...decisionProposals.map((decisionProposal) => '- ' + decisionProposal),
  ].join('\n')
}

// Sem hash no plano ou agora (arquivo novo, apagado, protegido): não dá para afirmar que está igual.
function isReadingChanged(snapshot: Record<string, string> | undefined, current: Record<string, string>, readingPath: string): boolean | undefined {
  const before = snapshot?.[readingPath]
  if (!before) return undefined
  return before !== current[readingPath]
}
