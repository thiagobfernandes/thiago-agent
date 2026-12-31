import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { classifyRequest, policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { buildRequestEnvelope, parseRequestEnvelope, type ReceivedDocumentType } from '../../../../shared/agent-kit/domain/request-envelope.js'
import { isInvalidStructuredOutput } from '../../../../shared/agent-kit/domain/agent-output.error.js'
import { OwnerMachineService, type OwnerMachineRequestType } from '../../../machine/index.js'
import {
  AtlasService,
  HumanAnswerKindEnum,
  classifyHumanAnswer,
  type AtlasTurn,
  type ConversationScopeType,
  type HumanAnswerTargetType,
} from '../../../project-management/index.js'
import { Injectable, Logger } from '@nestjs/common'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import type { InboundEventKeyType } from '../../domain/types/inbound-event.type.js'
import { InboundEventService, type InboundEventDecisionType } from '../services/inbound-event.service.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import {
  ConsultModeEnum,
  ConversationActionEnum,
  ConversationIntentEnum,
  ConversationalAgent,
  MACHINE_OWNER_ONLY_REPLY,
  MastersAdvisorAgent,
  ProjectIntentEnum,
  SpecialistEnum,
  StudyGuideAgent,
} from '../../../agents/index.js'
import type { ConversationalInputType, ConversationDecisionType, ConversationTurnType } from '../../../agents/index.js'
import { CreateTaskUseCase, TaskOriginEnum } from '../../../tasks/index.js'
import { ConversationEntity } from '../../domain/entities/conversation.entity.js'
import { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'
import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'
import { ConversationMessageRoleEnum } from '../../domain/enums/conversation-message-role.enum.js'
import { ConversationReplyDTO } from '../dtos/conversation-reply.dto.js'
import { HandleConversationMessageDTO } from '../dtos/handle-conversation-message.dto.js'
import { ConversationHistoryService } from '../services/conversation-history.service.js'
import { isApprovalRequestOpen } from '../services/approval-request.policy.js'
import { DirectiveRecordOutcomeEnum, UserDirectiveService, type DirectiveScopeType } from '../services/user-directive.service.js'
import { ConversationSummaryService, type ResolvedMemoryScopeType } from '../services/conversation-summary.service.js'
import { buildMemoryScope, type MemoryScopeType } from '../services/memory-scope.builder.js'
import { ProjectMemoryService } from '../services/project-memory.service.js'
import { parseOperationalCommand } from '../services/operational-command.parser.js'
import { OperationalQueryService } from '../services/operational-query.service.js'
import { ReplyReviewService } from '../services/reply-review.service.js'
import { TechnicalDebateService } from '../services/technical-debate.service.js'
import { buildDebateReply, DEBATE_DISABLED_REPLY, DEBATE_FAILED_REPLY, isExplicitDebateRequest } from '../services/technical-debate-reply.builder.js'
import { extractForgetCode, MemoryControlService } from '../services/memory-control.service.js'
import type { MemoryFactKindEnum } from '../../domain/enums/memory-fact-kind.enum.js'
import {
  ConversationRouteKindEnum,
  NOT_AUTHORIZED_REPLY,
  routeBeforeInterpretation,
  routeConversation,
  type ConversationRouteContextType,
  type ConversationRouteType,
  buildAnswerCommand,
} from '../services/conversation.router.js'

const INVALID_DECISION_REPLY = 'Não consegui entender direito o que você quer agora. Me fala de outro jeito?'
const PROJECT_MANAGER_UNAVAILABLE_REPLY = 'A gestão de projetos está desligada agora, então não consegui passar isso pro Atlas.'

const MACHINE_UNAVAILABLE_REPLY = 'O Hermes, que mexe na máquina, está desligado agora. Não executei nada.'

const RESTRICTED_CONTEXT_REPLY =
  'Contexto restrito. Para consultar o andamento, informe o projeto e peça o status. Para trabalho técnico, descreva a tarefa no projeto.'

const ONE_PROTECTED_PROJECT_REPLY = 'Essa mensagem fala de mais de um projeto de trabalho. Me manda um assunto por vez, um projeto em cada mensagem.'

const PROTECTED_DOCUMENT_REPLY =
  'Esse documento cita um projeto protegido, então não vou passar ele adiante: esse caminho usa a conta pessoal. Se for só estudo, me manda uma versão sem citar o projeto.'
const PROJECT_DOCUMENT_REPLY =
  'Li o documento, mas ainda não consigo passar arquivo pro Atlas numa demanda de projeto. Me escreve o pedido em texto. Se for plano de estudos, diz que é pro Learning Path Architect.'

// Quantas mensagens do solicitante para trás ainda valem como "o documento que eu mandei".
const RECENT_DOCUMENT_MESSAGES = 6
const DOCUMENT_MENTION = /\b(?:documento|arquivo|anexo|pdf|docx|plano|cronograma|roadmap|trilha|estudos?|learning path)\b/i

const DIAGNOSTIC_UNAVAILABLE_REPLY = 'Não consegui ler o estado da operação agora, então não vou chutar. Tenta de novo daqui a pouco.'

const TASK_ORIGIN_BY_CHANNEL: Record<ConversationChannelEnum, TaskOriginEnum> = {
  [ConversationChannelEnum.WHATSAPP]: TaskOriginEnum.WHATSAPP,
}

@Injectable()
export class HandleConversationMessageUseCase implements UseCasePort<HandleConversationMessageDTO, ConversationReplyDTO> {
  private readonly logger = new Logger(HandleConversationMessageUseCase.name)

  constructor(
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly conversationHistory: ConversationHistoryService,
    private readonly conversationalAgent: ConversationalAgent,
    private readonly createTaskUseCase: CreateTaskUseCase,
    private readonly studyGuideAgent: StudyGuideAgent,
    private readonly mastersAdvisorAgent: MastersAdvisorAgent,
    private readonly inboundEvents: InboundEventService,
    private readonly atlas?: AtlasService,
    private readonly userDirectives?: UserDirectiveService,
    private readonly projectMemory?: ProjectMemoryService,
    private readonly conversationSummaries?: ConversationSummaryService,
    private readonly memoryControl?: MemoryControlService,
    private readonly technicalDebate?: TechnicalDebateService,
    private readonly operationalQueries?: OperationalQueryService,
    private readonly replyReview?: ReplyReviewService,
    private readonly ownerMachine?: OwnerMachineService,
  ) {}

  // Entrega repetida do mesmo evento do canal (reconexão, reinício) não decide de novo nem duplica efeitos.
  async execute(handleConversationMessageDTO: HandleConversationMessageDTO): Promise<ConversationReplyDTO> {
    this.validateRequest(handleConversationMessageDTO)
    const { channel, requesterId } = handleConversationMessageDTO
    const conversationEntity = await this.conversationHistory.findOrCreateConversation(channel, requesterId)
    const inboundEventKey = buildInboundEventKey(handleConversationMessageDTO)
    const inboundEventDecision: InboundEventDecisionType = inboundEventKey ? await this.inboundEvents.begin(inboundEventKey) : { kind: 'process' }
    if (inboundEventDecision.kind === 'skip') return ConversationReplyDTO.duplicate(conversationEntity)
    if (inboundEventDecision.kind === 'replay') return this.replayReply(conversationEntity, inboundEventDecision.replyMessageId, inboundEventKey)
    try {
      const conversationReplyDTO = await this.handleMessage(handleConversationMessageDTO, conversationEntity, {
        inboundEventKey,
        requestMessageId: inboundEventDecision.requestMessageId,
      })
      if (handleConversationMessageDTO.ownerMessageId) this.scheduleSummary(conversationEntity.id, requesterId)
      return conversationReplyDTO
    } catch (error) {
      if (inboundEventKey) await this.inboundEvents.release(inboundEventKey)
      throw error
    }
  }

  private async replayReply(
    conversationEntity: ConversationEntity,
    replyMessageId: string,
    inboundEventKey?: InboundEventKeyType,
  ): Promise<ConversationReplyDTO> {
    const replyMessageEntity = await this.conversationHistory.findMessageById(replyMessageId)
    const conversationReplyDTO = ConversationReplyDTO.fromDecision(conversationEntity, { action: ConversationActionEnum.REPLY, reply: replyMessageEntity.text })
    conversationReplyDTO.eventId = inboundEventKey?.eventId
    return conversationReplyDTO
  }

  private async handleMessage(
    handleConversationMessageDTO: HandleConversationMessageDTO,
    conversationEntity: ConversationEntity,
    { inboundEventKey, requestMessageId }: InboundTurnType,
  ): Promise<ConversationReplyDTO> {
    const { requesterId } = handleConversationMessageDTO
    const text = redactSecretText(handleConversationMessageDTO.text)
    const document = redactDocument(handleConversationMessageDTO.document)
    const { ownerMessageId } = handleConversationMessageDTO
    // Retomada: o pedido já está no histórico e não entra duas vezes nem como mensagem anterior.
    const conversationMessages = (await this.conversationHistory.findRecentMessages(conversationEntity.id)).filter(
      (conversationMessageEntity) => conversationMessageEntity.id !== requestMessageId,
    )
    // Mensagem esquecida ou de conversa sobre a memória não volta ao contexto do James.
    const recentMessages = await this.excludeHiddenMessages(conversationMessages, ownerMessageId ? requesterId : undefined)
    // Escopo antes de qualquer prompt: decide a conta do James e o que do histórico ele pode ver nesta rodada. O foco herdado
    // vem de todas as mensagens: uma rodada pessoal sobre a memória (oculta) ainda tira a conversa do projeto anterior.
    const focus = {
      pendingProjectId: conversationEntity.pendingProject?.projectId,
      previousContextProject: findLastReplyContextProject(conversationMessages),
    }
    // Documento não herda o foco: só conta como projeto protegido se ele mesmo ou a legenda citar um.
    const scope = ownerMessageId ? await this.atlas?.conversationScope(document ? text + '\n' + document.text : text, document ? {} : focus) : undefined
    const contextProject = scope?.project?.slug
    const replyContext: ReplyContextType = { contextProject, inboundEventKey }
    const currentRequestMessageId =
      requestMessageId ??
      (await this.unitOfWork.run(() => this.recordRequest(conversationEntity, buildRequestEnvelope({ instruction: text, document }), replyContext)))
    // Memória só do dono e do escopo da rodada; a conta pessoal nunca recebe o que veio de contexto de trabalho.
    const memoryScope = ownerMessageId ? buildMemoryScope(requesterId, scope?.project) : undefined
    const directiveScope: DirectiveScopeType | undefined = ownerMessageId
      ? { ownerId: requesterId, professional: Boolean(scope?.project?.professional), projectSlug: scope?.project?.slug }
      : undefined
    const memoryControlScope = memoryScope && directiveScope ? { memoryScope, directiveScope, requestMessageId: currentRequestMessageId } : undefined
    const pending = conversationEntity.pendingProject
    const pendingEnvelope = conversationEntity.pendingPlan ? parseRequestEnvelope(conversationEntity.pendingPlan) : undefined
    const approvalRequestOpen = isApprovalRequestOpen(recentMessages, pendingEnvelope?.instruction)
    let change: AtlasTurn['pending'] | null | undefined
    let studioDemandId: string | undefined
    const turn: AtlasTurn = {
      linkDemand: (id) => {
        studioDemandId = id
      },
      pending,
      previous: recentMessages
        .filter((message) => message.isFromRequester())
        .slice(-4)
        .reverse()
        .map((message) => message.text),
      immediate: approvalRequestOpen,
      approval: approvalRequestOpen && isExplicitApproval(text),
      sentAt: handleConversationMessageDTO.sentAt,
      change: (value) => {
        change = value ?? null
      },
    }
    const replyManaged = async (reply: string, managedReplyContext = replyContext) =>
      this.unitOfWork.run(async () => {
        if (change !== undefined) {
          if (change) conversationEntity.proposePlan(reply, change)
          else conversationEntity.closePlanning()
          await this.conversationHistory.saveConversation(conversationEntity)
        }
        await this.appendAssistantMessage({ conversationId: conversationEntity.id, text: reply, studioDemandId }, managedReplyContext)
        return this.buildReply(
          conversationEntity,
          { action: change ? ConversationActionEnum.PROPOSE_PLAN : ConversationActionEnum.REPLY, reply },
          managedReplyContext,
        )
      })
    if (document && scope?.project) return replyManaged(PROTECTED_DOCUMENT_REPLY)
    // Conversa sobre a memória fica fora do contexto dos agentes depois (histórico do James e resumos).
    const replyMemoryTurn = async (reply: string) => {
      const { conversationReplyDTO, replyMessageId } = await this.unitOfWork.run(async () => ({
        replyMessageId: await this.appendAssistantMessage({ conversationId: conversationEntity.id, text: reply }, replyContext),
        conversationReplyDTO: this.buildReply(conversationEntity, { action: ConversationActionEnum.REPLY, reply }, replyContext),
      }))
      await this.memoryControl?.hideMessages(requesterId, [currentRequestMessageId, replyMessageId])
      return conversationReplyDTO
    }
    // Confirmação de exclusão, como “aprovo CÓDIGO”: comando exato do dono, antes de qualquer interpretação.
    const forgetCode = memoryControlScope ? extractForgetCode(text) : undefined
    if (forgetCode && memoryControlScope && this.memoryControl) return replyMemoryTurn(await this.memoryControl.forget(forgetCode, memoryControlScope))
    // Antes do James, só comandos completos e objetivos (código, aprovação, cancelamento, "Atlas …"); texto livre é com ele.
    // Plano de estudos nunca é trabalho de projeto, mesmo falando em criar tarefas, API ou backend.
    const legacyPlan = !pending && ownerMessageId && !pendingEnvelope?.studyPlan ? pendingEnvelope?.instruction : undefined
    const routeContext: ConversationRouteContextType = {
      isOwner: Boolean(ownerMessageId),
      pendingProjectCode: pending?.code,
      hasPendingPlan: Boolean(conversationEntity.pendingPlan),
      hasPendingProjectPlan: Boolean(pending),
      approvalRequestOpen,
      hasLegacyProjectPlan: Boolean(legacyPlan && isLegacyProjectPlan(legacyPlan)),
      explicitApproval: turn.approval,
      text,
    }
    const routeInput: RouteInputType = { text, ownerMessageId, requesterId, turn, legacyPlan }
    const directRoute = routeBeforeInterpretation(routeContext)
    // Resposta à pergunta que parou uma tarefa: determinística e antes do modelo, só para o dono.
    const lastAssistantText = recentMessages.findLast((message) => !message.isFromRequester())?.text
    const humanAnswer = ownerMessageId
      ? await this.atlas?.resolveHumanAnswer({
          text,
          quotedText: handleConversationMessageDTO.quotedText,
          lastAssistantText,
          approvalRequestOpen,
        })
      : undefined
    if (humanAnswer) return replyManaged(await this.followHumanAnswer(humanAnswer, routeInput))
    const operationalReply = ownerMessageId && !directRoute ? await this.answerOperationalCommand(text, lastAssistantText) : undefined
    if (operationalReply) return replyManaged(operationalReply)
    // "Sim" à pergunta que o Hermes deixou na tela: volta para ele com a proposta inteira, sem virar pedido solto ao Atlas.
    const machineProposal = ownerMessageId && !approvalRequestOpen ? await this.findConfirmedProposal(requesterId, text, lastAssistantText) : undefined
    // Proposta de projeto fora do escopo da rodada não segue: iria para a conta errada.
    if (machineProposal && (!scope || scope.isVisible(machineProposal)))
      return replyManaged(
        await this.operateMachine({
          eventKey: inboundEventKey?.eventId,
          requesterId,
          instruction: 'O dono confirmou a sua última proposta. Faça o que você propôs nela, só isso:\n' + machineProposal,
          originalMessage: text,
          history: (scope ? filterVisibleHistory(recentMessages, scope) : recentMessages).map(mapConversationTurn),
          project: scope?.project && { slug: scope.project.slug, professional: scope.project.professional },
        }),
      )
    const managed = directRoute
      ? await this.followRoute(directRoute, routeInput)
      : await this.atlas?.handle(text, ownerMessageId, requesterId, { ...turn, commandsOnly: Boolean(ownerMessageId) })
    if (managed) return replyManaged(managed)
    const restricted = await this.atlas?.privateContext()
    // Quem não é o dono não fala de projeto profissional. Para o dono, o James decide sempre a ação, mas só com o contexto do
    // escopo da rodada (conta de trabalho para projeto profissional) e nunca com o de outro projeto protegido.
    if (
      !ownerMessageId &&
      (restricted?.(text) || (document && restricted?.(document.text)) || (conversationEntity.pendingPlan && restricted?.(conversationEntity.pendingPlan)))
    )
      return replyManaged(RESTRICTED_CONTEXT_REPLY)
    if (scope?.ambiguous) return replyManaged(ONE_PROTECTED_PROJECT_REPLY)
    const safeHistory = scope ? filterVisibleHistory(recentMessages, scope) : this.buildSafeHistory(recentMessages, restricted, ownerMessageId)
    const pendingPlan =
      conversationEntity.pendingPlan && (!scope || scope.isVisible(conversationEntity.pendingPlan)) ? conversationEntity.pendingPlan : undefined
    // O documento pode vir numa mensagem e o pedido na seguinte. O do plano em discussão já vai junto do plano.
    const isDocumentVisible = (content: string) => (scope ? scope.isVisible(content) : !restricted?.(content))
    const activeDocument = document ?? (pendingPlan && pendingEnvelope?.document ? undefined : findRecentDocument(recentMessages, text, isDocumentVisible))
    const projects = ownerMessageId ? await this.atlas?.projectNames(scope) : undefined
    // Sem plano pendente, o último plano exibido continua consultável (resumir o que foi aprovado, C15).
    const lastShownPlan = ownerMessageId ? await this.atlas?.recentPlan(requesterId, scope) : undefined
    const recentPlan = pendingPlan ? undefined : lastShownPlan
    // O dono viu a versão curta; o James precisa da completa para responder sobre o plano.
    const discussedPlan = pendingPlan && pending?.code && lastShownPlan?.startsWith(pending.code + ' ') ? lastShownPlan : pendingPlan
    // Só o dono: o estado vem do banco e da outbox, não do histórico, e respeita o escopo da rodada.
    const demandStatus = ownerMessageId ? await this.findDemandStatus(requesterId, text, scope) : undefined
    // Memória só depois do estado: sem estado confiável, o resumo antigo não entra (não vira base de ação nem de status).
    const projectMemory =
      memoryScope && demandStatus !== DEMAND_STATUS_UNAVAILABLE ? await this.projectMemory?.buildContext(memoryScope, conversationEntity.id) : undefined
    const directives = directiveScope ? await this.userDirectives?.buildContext(directiveScope) : undefined
    const diagnosticTools = ownerMessageId && scope ? this.operationalQueries?.buildTools(scope.isVisible) : undefined
    const decide = (message: string, ownerTurn: boolean) =>
      this.decideInScope(scope, () =>
        this.decideNextStep(conversationEntity, safeHistory, message, {
          projects,
          pendingPlan: discussedPlan,
          recentPlan,
          demandStatus,
          directives,
          projectMemory,
          diagnosticTools,
          trustApproval: ownerTurn,
          ownerTurn,
        }),
      )
    const interpretedDecision = await decide(buildRequestEnvelope({ instruction: text, document: activeDocument }), Boolean(ownerMessageId))
    // Sem marca de projeto: a próxima rodada não herda o foco de uma conta que acabou de falhar.
    if (!interpretedDecision) return replyManaged(buildWorkAccountUnavailableReply(scope?.project?.name), { ...replyContext, contextProject: undefined })
    if (interpretedDecision.memoryRequest)
      return memoryControlScope && this.memoryControl
        ? replyMemoryTurn(await this.memoryControl.handle(interpretedDecision.memoryRequest, memoryControlScope))
        : replyManaged(NO_MEMORY_FOR_CONTACT_REPLY)
    const initialDecision = await this.recordPreferenceWhenDeclared(interpretedDecision, directiveScope, currentRequestMessageId)
    await this.recordFactWhenDeclared(initialDecision, memoryScope, currentRequestMessageId)
    const untargetedAnswer =
      ownerMessageId && initialDecision.intent === ConversationIntentEnum.ANSWER && !initialDecision.demandCode
        ? await this.atlas?.resolveUntargetedAnswer(text)
        : undefined
    if (untargetedAnswer) return replyManaged(await this.followHumanAnswer(untargetedAnswer, routeInput))
    const route = routeConversation(initialDecision, routeContext)
    if (document && PROJECT_ROUTES.includes(route.kind)) return replyManaged(PROJECT_DOCUMENT_REPLY)
    const routedReply = await this.followRoute(route, routeInput)
    if (routedReply) return replyManaged(routedReply)

    if (initialDecision.action === ConversationActionEnum.MACHINE)
      return replyManaged(
        ownerMessageId
          ? await this.operateMachine({
              eventKey: inboundEventKey?.eventId,
              requesterId,
              instruction: initialDecision.question?.trim() || text,
              originalMessage: text,
              history: safeHistory.map(mapConversationTurn),
              document: activeDocument,
              project: scope?.project && { slug: scope.project.slug, professional: scope.project.professional },
            })
          : MACHINE_OWNER_ONLY_REPLY,
      )
    const consultedDecision = await this.consultSpecialistWhenNeeded(initialDecision, text, scope, activeDocument)
    // A rodada pedida pelo revisor não é do dono: roda só de leitura e dela só o texto é aproveitado.
    const conversationDecision =
      ownerMessageId && this.replyReview
        ? await this.replyReview.reviewReply({
            subjectId: currentRequestMessageId,
            conversationId: conversationEntity.id,
            question: text,
            decision: consultedDecision,
            // Sem escopo não dá para afirmar que o conteúdo é pessoal.
            professional: !scope || Boolean(scope.project?.professional),
            isVisible: (evidence) => Boolean(scope?.isVisible(evidence)),
            askAgain: (reviewNote) => decide(text + '\n\n' + reviewNote, false),
          })
        : consultedDecision
    // Ajuste do plano mantém o documento que já estava nele.
    const planDocument = activeDocument ?? (initialDecision.intent === ConversationIntentEnum.REFINE ? pendingEnvelope?.document : undefined)
    const taskId = await this.unitOfWork.run(() => this.applyDecision(conversationEntity, conversationDecision, replyContext, planDocument))
    return this.buildReply(conversationEntity, conversationDecision, replyContext, taskId)
  }

  // Consulta operacional curta do dono: resposta do banco e da fila, sem gastar modelo. Na falha diz que não leu, em vez de deixar o James supor.
  private async answerOperationalCommand(text: string, lastAssistantText?: string): Promise<string | undefined> {
    const operationalCommand = this.operationalQueries && parseOperationalCommand(text, lastAssistantText)
    if (!operationalCommand) return undefined
    try {
      return await this.operationalQueries?.answer(operationalCommand)
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.DEMAND_STATUS_UNAVAILABLE, error })
      return DIAGNOSTIC_UNAVAILABLE_REPLY
    }
  }

  private async followHumanAnswer(humanAnswer: HumanAnswerTargetType, routeInput: RouteInputType): Promise<string> {
    if (humanAnswer.kind === 'ask') return humanAnswer.reply
    const command = buildAnswerCommand(humanAnswer.code, humanAnswer.text)
    return (await this.followRoute({ kind: ConversationRouteKindEnum.ATLAS_COMMAND, command }, routeInput)) ?? PROJECT_MANAGER_UNAVAILABLE_REPLY
  }

  // A preferência declarada passa pela validação do backend; recusa ou falha troca a confirmação do James pela explicação.
  private async recordPreferenceWhenDeclared(
    conversationDecision: ConversationDecisionType,
    directiveScope: DirectiveScopeType | undefined,
    requestMessageId: string,
  ): Promise<ConversationDecisionType> {
    if (!conversationDecision.preference || !directiveScope || !this.userDirectives) return conversationDecision
    const directiveRecordOutcome = await this.userDirectives.record(directiveScope, conversationDecision.preference, 'message:' + requestMessageId)
    const outcomeReply = DIRECTIVE_OUTCOME_REPLIES[directiveRecordOutcome]
    return outcomeReply ? { ...conversationDecision, reply: outcomeReply } : conversationDecision
  }

  // Decisão ou fato que o próprio dono afirmou. Silencioso: a resposta do James segue sobre a mensagem.
  private async recordFactWhenDeclared(
    conversationDecision: ConversationDecisionType,
    memoryScope: MemoryScopeType | undefined,
    requestMessageId: string,
  ): Promise<void> {
    const memoryFact = conversationDecision.memoryFact
    if (!memoryFact || !memoryScope || !this.projectMemory) return
    await this.projectMemory.recordFact(memoryScope, { ...memoryFact, kind: memoryFact.kind as MemoryFactKindEnum }, 'message:' + requestMessageId)
  }

  // Falha ao ler o estado não derruba a conversa: o James é avisado de que não pode afirmar andamento.
  private async findDemandStatus(requesterId: string, text: string, scope: ConversationScopeType | undefined): Promise<string | undefined> {
    try {
      return await this.atlas?.demandStatus(requesterId, text, scope)
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.DEMAND_STATUS_UNAVAILABLE, error })
      return DEMAND_STATUS_UNAVAILABLE
    }
  }

  private scheduleSummary(conversationId: string, ownerId: string): void {
    this.conversationSummaries?.schedule({ conversationId, ownerId, resolveScope: (contextProject) => this.resolveMemoryScope(ownerId, contextProject) })
  }

  // Mesmo critério de visibilidade da rodada: o trecho de um projeto protegido só com mensagens dele; o pessoal sem nenhuma.
  private async resolveMemoryScope(ownerId: string, contextProject: string | undefined): Promise<ResolvedMemoryScopeType | undefined> {
    if (!this.atlas) return contextProject ? undefined : { memoryScope: buildMemoryScope(ownerId), isVisible: (_text, messageProject) => !messageProject }
    const scope = await this.atlas.conversationScope('', { previousContextProject: contextProject })
    if (contextProject && scope.project?.slug !== contextProject) return undefined
    return { memoryScope: buildMemoryScope(ownerId, scope.project), isVisible: scope.isVisible }
  }

  // Executa a rota escolhida pelo roteador. `undefined` = o Atlas não assumiu e a decisão do James é aplicada.
  private async followRoute(
    route: ConversationRouteType,
    { text, ownerMessageId, requesterId, turn, legacyPlan }: RouteInputType,
  ): Promise<string | undefined> {
    switch (route.kind) {
      case ConversationRouteKindEnum.BLOCKED:
        return route.reply
      case ConversationRouteKindEnum.ATLAS_APPROVAL:
        return (
          (await this.atlas?.handle(text, ownerMessageId, requesterId, { ...turn, approval: true, commandsOnly: true, approvalNote: route.note })) ??
          NOT_AUTHORIZED_REPLY
        )
      case ConversationRouteKindEnum.ATLAS_LEGACY_PLAN:
        return this.atlas?.handle(route.approve ? legacyPlan! : legacyPlan + '\nDecisões do proprietário: ' + text, ownerMessageId, requesterId, {
          ...turn,
          development: true,
          legacyApproval: turn.immediate && route.approve,
        })
      case ConversationRouteKindEnum.ATLAS_PROJECT:
        return (
          (await this.atlas?.handle(text, ownerMessageId, requesterId, {
            ...turn,
            routed: route.projectIntent,
            projectSlug: route.projectSlug,
            // Pedido de plano, não categoria: a operação (leitura, desenvolvimento...) continua saindo do texto no Atlas.
            development: route.projectIntent === ProjectIntentEnum.PLAN,
          })) ?? PROJECT_MANAGER_UNAVAILABLE_REPLY
        )
      case ConversationRouteKindEnum.ATLAS_COMMAND:
        return (await this.atlas?.handle(route.command, ownerMessageId, requesterId, { ...turn, commandsOnly: true })) ?? PROJECT_MANAGER_UNAVAILABLE_REPLY
      case ConversationRouteKindEnum.ATLAS_PROPOSAL:
        return this.atlas?.handle(text, ownerMessageId, requesterId, { ...turn, development: true })
      default:
        return undefined
    }
  }

  private async excludeHiddenMessages(recentMessages: ConversationMessageEntity[], ownerId: string | undefined): Promise<ConversationMessageEntity[]> {
    if (!ownerId || !this.memoryControl) return recentMessages
    const hiddenIds = await this.memoryControl.findHiddenMessageIds(
      ownerId,
      recentMessages.map((conversationMessageEntity) => conversationMessageEntity.id),
    )
    return recentMessages.filter((conversationMessageEntity) => !hiddenIds.has(conversationMessageEntity.id))
  }

  private async recordRequest(conversationEntity: ConversationEntity, text: string, { contextProject, inboundEventKey }: ReplyContextType): Promise<string> {
    const requestMessageEntity = await this.conversationHistory.appendMessage({
      conversationId: conversationEntity.id,
      role: ConversationMessageRoleEnum.REQUESTER,
      text,
      contextProject,
    })
    if (inboundEventKey) await this.inboundEvents.recordRequest(inboundEventKey, requestMessageEntity.id)
    return requestMessageEntity.id
  }

  // Sempre dentro da transação da resposta: gravar a resposta e marcar o evento como respondido é um passo só.
  private async appendAssistantMessage(
    { conversationId, text, taskId, studioDemandId }: { conversationId: string; text: string; taskId?: string; studioDemandId?: string },
    { contextProject, inboundEventKey }: ReplyContextType,
  ): Promise<string> {
    const replyMessageEntity = await this.conversationHistory.appendMessage({
      conversationId,
      role: ConversationMessageRoleEnum.ASSISTANT,
      text,
      taskId,
      contextProject,
    })
    if (inboundEventKey) await this.inboundEvents.recordReply(inboundEventKey, replyMessageEntity.id, studioDemandId)
    return replyMessageEntity.id
  }

  private buildReply(
    conversationEntity: ConversationEntity,
    conversationDecision: ConversationDecisionType,
    { inboundEventKey }: ReplyContextType,
    taskId?: string,
  ): ConversationReplyDTO {
    const conversationReplyDTO = ConversationReplyDTO.fromDecision(conversationEntity, conversationDecision, taskId)
    conversationReplyDTO.eventId = inboundEventKey?.eventId
    return conversationReplyDTO
  }

  // Projeto profissional: o James roda na conta de trabalho (routeContextProjectAccount). Se ela falhar, a rodada para aqui,
  // sem cair na conta pessoal com o conteúdo profissional.
  private async decideInScope(
    scope: ConversationScopeType | undefined,
    decide: () => Promise<ConversationDecisionType>,
  ): Promise<ConversationDecisionType | undefined> {
    const project = scope?.project
    if (!project) return decide()
    try {
      return await CorrelationContext.run({ contextProject: { slug: project.slug, professional: project.professional } }, decide)
    } catch (error) {
      if (!project.professional) throw error
      this.logger.warn({ event: LogEventEnum.CONVERSATION_WORK_ACCOUNT_UNAVAILABLE, error })
      return undefined
    }
  }

  // Quem não é o dono não vê mensagens de projeto profissional.
  private buildSafeHistory(
    recentMessages: ConversationMessageEntity[],
    restricted: ((text: string) => boolean) | undefined,
    ownerMessageId?: string,
  ): ConversationMessageEntity[] {
    if (!restricted || !recentMessages.some((message) => restricted(message.text))) return recentMessages
    return ownerMessageId ? recentMessages : []
  }

  private validateRequest(handleConversationMessageDTO: HandleConversationMessageDTO): void {
    if (!handleConversationMessageDTO.text.trim()) {
      throw new DomainException('handle-conversation-message', 'invalid payload', 'message text is required', ExceptionStatusEnum.BAD_REQUEST)
    }
  }

  private async decideNextStep(
    conversationEntity: ConversationEntity,
    recentMessages: ConversationMessageEntity[],
    text: string,
    { projects, pendingPlan, recentPlan, demandStatus, directives, projectMemory, diagnosticTools, trustApproval, ownerTurn }: DecisionContextType,
  ): Promise<ConversationDecisionType> {
    const decision = await this.findConversationalDecision({
      message: text,
      history: recentMessages.map((conversationMessageEntity) => mapConversationTurn(conversationMessageEntity)),
      pendingPlan,
      recentPlan,
      demandStatus,
      projects,
      pendingProjectPlan: Boolean(conversationEntity.pendingProject),
      directives,
      projectMemory,
      ownerTurn,
      diagnosticTools,
    })
    // Para o dono, a aprovação é o James quem entende ("pode seguir, e aprovo"); para os demais, só as frases fixas.
    if (decision.action === ConversationActionEnum.EXECUTE && conversationEntity.pendingPlan && !trustApproval && !isExplicitApproval(text)) {
      return {
        action: ConversationActionEnum.REPLY,
        reply: 'O plano continua em aberto. Se estiver tudo certo com essa versão, manda “pode seguir”. Se quiser mudar algo, me diz o ajuste.',
      }
    }
    if (decision.action === ConversationActionEnum.EXECUTE)
      return { ...decision, reply: 'Recebi a aprovação e registrei a solicitação. Te aviso quando houver progresso.' }
    return decision
  }

  // Saída fora do contrato não vira efeito: o solicitante recebe uma pergunta e nada é gravado além da conversa.
  private async findConversationalDecision(conversationalInput: ConversationalInputType): Promise<ConversationDecisionType> {
    try {
      return (await this.conversationalAgent.execute(conversationalInput)).output
    } catch (error) {
      if (!isInvalidStructuredOutput(error)) throw error
      this.logger.warn({ event: LogEventEnum.CONVERSATION_DECISION_INVALID, message: 'conversational output outside the contract' })
      return { action: ConversationActionEnum.REPLY, reply: INVALID_DECISION_REPLY }
    }
  }

  // Fora da transação: o especialista pode levar um minuto pesquisando. A resposta dele é a que o solicitante recebe.
  // Os especialistas rodam na conta pessoal: numa rodada de projeto profissional a pergunta não sai do escopo.
  private async consultSpecialistWhenNeeded(
    conversationDecision: ConversationDecisionType,
    text: string,
    scope?: ConversationScopeType,
    document?: ReceivedDocumentType,
  ): Promise<ConversationDecisionType> {
    const { action, specialist, question } = conversationDecision
    if (action !== ConversationActionEnum.CONSULT) return conversationDecision
    if (scope?.project?.professional)
      return { ...conversationDecision, action: ConversationActionEnum.REPLY, reply: buildConsultOutsideScopeReply(scope.project.name) }
    if (conversationDecision.consultMode === ConsultModeEnum.DEBATE && isExplicitDebateRequest(text))
      return { ...conversationDecision, action: ConversationActionEnum.REPLY, reply: await this.debateWhenEnabled(question?.trim() || text, scope) }
    if (!specialist) return { ...conversationDecision, action: ConversationActionEnum.REPLY }
    const agentExecutionResult = await this.findSpecialistAgent(specialist).execute({
      question: buildRequestEnvelope({ instruction: question?.trim() || text, document }),
    })
    return { ...conversationDecision, reply: agentExecutionResult.output }
  }

  // Fora da transação e sem revisão automática: a resposta é o relato do que foi feito.
  private async operateMachine(ownerMachineRequest: OwnerMachineRequestType): Promise<string> {
    return this.ownerMachine ? this.ownerMachine.operate(ownerMachineRequest) : MACHINE_UNAVAILABLE_REPLY
  }

  private async findConfirmedProposal(requesterId: string, text: string, lastAssistantText: string | undefined): Promise<string | undefined> {
    if (!this.ownerMachine || !CONFIRMATIONS.includes(classifyHumanAnswer(text))) return undefined
    return this.ownerMachine.findOpenProposal(requesterId, lastAssistantText)
  }

  // Debate a pedido (RM-027): só leitura do problema, sem tarefa, sem workspace e sem publicação. Desligado, informa o limite.
  private async debateWhenEnabled(problem: string, scope?: ConversationScopeType): Promise<string> {
    if (!this.technicalDebate?.isEnabled()) return DEBATE_DISABLED_REPLY
    const technicalDebateResult = await this.technicalDebate.debate({ problem, projectName: scope?.project?.name })
    if (!technicalDebateResult.synthesis) return DEBATE_FAILED_REPLY
    return buildDebateReply(technicalDebateResult.synthesis, technicalDebateResult.missingPerspectives)
  }

  private findSpecialistAgent(specialist: SpecialistEnum): StudyGuideAgent | MastersAdvisorAgent {
    return specialist === SpecialistEnum.MASTERS_ADVISOR ? this.mastersAdvisorAgent : this.studyGuideAgent
  }

  private async applyDecision(
    conversationEntity: ConversationEntity,
    conversationDecision: ConversationDecisionType,
    replyContext: ReplyContextType,
    document?: ReceivedDocumentType,
  ): Promise<string | undefined> {
    const taskId = await this.applyAction(conversationEntity, conversationDecision, document)
    await this.conversationHistory.saveConversation(conversationEntity)
    await this.appendAssistantMessage({ conversationId: conversationEntity.id, text: conversationDecision.reply, taskId }, replyContext)
    return taskId
  }

  private async applyAction(
    conversationEntity: ConversationEntity,
    conversationDecision: ConversationDecisionType,
    document?: ReceivedDocumentType,
  ): Promise<string | undefined> {
    if (conversationDecision.action === ConversationActionEnum.EXECUTE) {
      return this.startApprovedPlan(conversationEntity)
    }
    if (conversationDecision.action === ConversationActionEnum.PROPOSE_PLAN) {
      const { reply, studyPlan } = conversationDecision
      conversationEntity.proposePlan(buildRequestEnvelope({ instruction: reply, studyPlan, document }))
    }
    if (conversationDecision.action === ConversationActionEnum.DISCARD_PLAN) {
      conversationEntity.closePlanning()
    }
    return undefined
  }

  // A confirmação autoriza a versão salva na rodada anterior.
  private async startApprovedPlan(conversationEntity: ConversationEntity): Promise<string> {
    const approvedPlan = conversationEntity.approvePlan()
    const taskOutputDTO = await this.createTaskUseCase.execute({
      request: approvedPlan,
      origin: TASK_ORIGIN_BY_CHANNEL[conversationEntity.channel],
      requesterId: conversationEntity.requesterId,
    })
    return taskOutputDTO.id
  }
}

const CONFIRMATIONS: readonly HumanAnswerKindEnum[] = [HumanAnswerKindEnum.AFFIRMATION, HumanAnswerKindEnum.CONTINUE]

const PROJECT_ROUTES: readonly ConversationRouteKindEnum[] = [ConversationRouteKindEnum.ATLAS_PROJECT, ConversationRouteKindEnum.ATLAS_PROPOSAL]

type RouteInputType = { text: string; ownerMessageId?: string; requesterId: string; turn: AtlasTurn; legacyPlan?: string }

type DecisionContextType = Pick<ConversationalInputType, 'diagnosticTools'> & {
  projects?: string[]
  pendingPlan?: string
  recentPlan?: string
  demandStatus?: string
  directives?: string
  projectMemory?: string
  trustApproval: boolean
  ownerTurn: boolean
}

const NO_MEMORY_FOR_CONTACT_REPLY = 'Não guardo memória de conversa para este contato.'

const DEMAND_STATUS_UNAVAILABLE = 'Indisponível agora: não consegui ler o estado das demandas no banco. Não afirme andamento de nenhuma demanda.'

const DIRECTIVE_OUTCOME_REPLIES: Partial<Record<DirectiveRecordOutcomeEnum, string>> = {
  [DirectiveRecordOutcomeEnum.REJECTED]:
    'Isso eu não guardo como preferência: preferência é só sobre o jeito de eu responder e não muda permissão, aprovação nem credencial. Nada foi alterado.',
  [DirectiveRecordOutcomeEnum.UNAVAILABLE]: 'Não consegui guardar essa preferência agora. Sigo assim nesta conversa, mas ela não ficou registrada.',
  [DirectiveRecordOutcomeEnum.DISABLED]: 'A memória de preferências está desligada, então não guardei. Sigo assim nesta conversa.',
}

type ReplyContextType = { contextProject?: string; inboundEventKey?: InboundEventKeyType }

type InboundTurnType = { inboundEventKey?: InboundEventKeyType; requestMessageId?: string }

function buildInboundEventKey({ channel, requesterId, eventId }: HandleConversationMessageDTO): InboundEventKeyType | undefined {
  return eventId ? { channel, requesterId, eventId } : undefined
}

function redactDocument(document: ReceivedDocumentType | undefined): ReceivedDocumentType | undefined {
  return document && { fileName: redactSecretText(document.fileName), text: redactSecretText(document.text) }
}

// Vale o documento da mensagem anterior do solicitante, ou um pouco mais antigo se a mensagem fala dele.
function findRecentDocument(
  recentMessages: ConversationMessageEntity[],
  text: string,
  isVisible: (content: string) => boolean,
): ReceivedDocumentType | undefined {
  const requesterMessages = recentMessages.filter((conversationMessageEntity) => conversationMessageEntity.isFromRequester())
  const candidates = requesterMessages.slice(DOCUMENT_MENTION.test(text) ? -RECENT_DOCUMENT_MESSAGES : -1)
  const document = candidates.findLast((conversationMessageEntity) => conversationMessageEntity.document)?.document
  return document && isVisible(document.text) ? document : undefined
}

function filterVisibleHistory(recentMessages: ConversationMessageEntity[], scope: ConversationScopeType): ConversationMessageEntity[] {
  return recentMessages.filter((conversationMessageEntity) => scope.isVisible(conversationMessageEntity.text, conversationMessageEntity.contextProject))
}

// Projeto da última resposta do assistente: o foco que uma mensagem sem projeto citado continua.
function findLastReplyContextProject(recentMessages: ConversationMessageEntity[]): string | undefined {
  return recentMessages.findLast((conversationMessageEntity) => !conversationMessageEntity.isFromRequester())?.contextProject
}

function buildWorkAccountUnavailableReply(projectName = 'esse projeto'): string {
  return 'Não consegui falar com a conta de trabalho agora, então não tratei essa mensagem sobre ' + projectName + '. Tenta de novo daqui a pouco.'
}

function buildConsultOutsideScopeReply(projectName: string): string {
  return 'Essa dúvida de estudo eu respondo fora do assunto ' + projectName + ': me pergunta de novo sem citar o projeto.'
}

function mapConversationTurn(conversationMessageEntity: ConversationMessageEntity): ConversationTurnType {
  return { fromRequester: conversationMessageEntity.isFromRequester(), text: redactSecretText(conversationMessageEntity.text) }
}

// A decisão do modelo sozinha não autoriza o efeito. Uma ressalva depois do aceite exige outra rodada.
// Só a recuperação de planos legados (sem demanda no Atlas) exige o plano entre as últimas mensagens. No fluxo do Atlas, o "sim"
// aprova a versão pendente a qualquer momento, e o Atlas recusa se ela tiver mudado.

// O que conta aqui é o texto do plano salvo (domínio), não a mensagem do dono.
function isLegacyProjectPlan(legacyPlan: string): boolean {
  return (
    policies[classifyRequest(legacyPlan)].card ||
    /\b(?:agent-workspace|skills?|rules?|scripts?|endpoints?|backend|frontend|fluxo do trello)\b/i.test(legacyPlan)
  )
}

function isExplicitApproval(text: string): boolean {
  const normalized = text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
  return /^(?:(?:sim|ok|beleza|fechado)[,\s]+)?(?:sim|ok|aprovado|aprovo(?: o plano)?|confirmo|fechado|bora|manda (?:ver|bala)|pode (?:seguir|executar|comecar|implementar)|segue(?: o plano)?|👍)[.!\s👍]*$/u.test(
    normalized,
  )
}
