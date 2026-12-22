import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { classifyRequest, policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { AtlasService, type AtlasTurn } from '../../../project-management/index.js'
import { Injectable } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ConversationActionEnum, ConversationalAgent, MastersAdvisorAgent, ProjectIntentEnum, SpecialistEnum, StudyGuideAgent } from '../../../agents/index.js'
import type { ConversationDecisionType, ConversationTurnType } from '../../../agents/index.js'
import { CreateTaskUseCase, TaskOriginEnum } from '../../../tasks/index.js'
import { ConversationEntity } from '../../domain/entities/conversation.entity.js'
import { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'
import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'
import { ConversationMessageRoleEnum } from '../../domain/enums/conversation-message-role.enum.js'
import { ConversationReplyDTO } from '../dtos/conversation-reply.dto.js'
import { HandleConversationMessageDTO } from '../dtos/handle-conversation-message.dto.js'
import { ConversationHistoryService } from '../services/conversation-history.service.js'

const PROJECT_MANAGER_UNAVAILABLE_REPLY = 'A gestão de projetos está desligada agora, então não consegui passar isso pro Atlas.'

const RESTRICTED_CONTEXT_REPLY =
  'Contexto restrito. Para consultar o andamento, informe o projeto e peça o status. Para trabalho técnico, descreva a tarefa no projeto.'

const TASK_ORIGIN_BY_CHANNEL: Record<ConversationChannelEnum, TaskOriginEnum> = {
  [ConversationChannelEnum.WHATSAPP]: TaskOriginEnum.WHATSAPP,
}

@Injectable()
export class HandleConversationMessageUseCase implements UseCasePort<HandleConversationMessageDTO, ConversationReplyDTO> {
  constructor(
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly conversationHistory: ConversationHistoryService,
    private readonly conversationalAgent: ConversationalAgent,
    private readonly createTaskUseCase: CreateTaskUseCase,
    private readonly studyGuideAgent: StudyGuideAgent,
    private readonly mastersAdvisorAgent: MastersAdvisorAgent,
    private readonly atlas?: AtlasService,
  ) {}

  async execute(handleConversationMessageDTO: HandleConversationMessageDTO): Promise<ConversationReplyDTO> {
    this.validateRequest(handleConversationMessageDTO)
    const { channel, requesterId } = handleConversationMessageDTO
    const text = redactSecretText(handleConversationMessageDTO.text)
    const conversationEntity = await this.conversationHistory.findOrCreateConversation(channel, requesterId)
    const recentMessages = await this.conversationHistory.findRecentMessages(conversationEntity.id)
    await this.conversationHistory.appendMessage({ conversationId: conversationEntity.id, role: ConversationMessageRoleEnum.REQUESTER, text })
    const { ownerMessageId } = handleConversationMessageDTO
    const pending = conversationEntity.pendingProject
    let change: AtlasTurn['pending'] | null | undefined
    const turn: AtlasTurn = {
      pending,
      previous: recentMessages
        .filter((message) => message.isFromRequester())
        .slice(-4)
        .reverse()
        .map((message) => message.text),
      immediate: isPlanStillInView(recentMessages, conversationEntity.pendingPlan),
      approval: isExplicitApproval(text),
      change: (value) => {
        change = value ?? null
      },
    }
    const replyManaged = async (reply: string) =>
      this.unitOfWork.run(async () => {
        if (change !== undefined) {
          if (change) conversationEntity.proposePlan(reply, change)
          else conversationEntity.closePlanning()
          await this.conversationHistory.saveConversation(conversationEntity)
        }
        await this.conversationHistory.appendMessage({ conversationId: conversationEntity.id, role: ConversationMessageRoleEnum.ASSISTANT, text: reply })
        return ConversationReplyDTO.fromDecision(conversationEntity, {
          action: change ? ConversationActionEnum.PROPOSE_PLAN : ConversationActionEnum.REPLY,
          reply,
        })
      })
    const legacy = !pending && ownerMessageId && conversationEntity.pendingPlan
    const recover =
      legacy &&
      (policies[classifyRequest(legacy)].card || /\b(?:agent-workspace|skills?|rules?|scripts?|endpoints?|backend|frontend|fluxo do trello)\b/i.test(legacy)) &&
      (turn.approval || /\b(?:sim|ajust[ae]|mud[ae]|dentro|verifique|prefiro)\b/i.test(text))
    const managed = recover
      ? await this.atlas?.handle(turn.approval ? legacy : legacy + '\nDecisões do proprietário: ' + text, ownerMessageId, requesterId, {
          ...turn,
          development: true,
          legacyApproval: turn.immediate && turn.approval,
        })
      : await this.atlas?.handle(text, ownerMessageId, requesterId, { ...turn, commandsOnly: Boolean(ownerMessageId) })
    if (managed) return replyManaged(managed)
    const restricted = await this.atlas?.privateContext()
    // Quem não é o dono não fala de projeto profissional. Para o dono, o James decide sempre (escolha dele): entende negação e
    // contexto e diz o projeto; a execução técnica continua na conta de trabalho.
    if (!ownerMessageId && (restricted?.(text) || (conversationEntity.pendingPlan && restricted?.(conversationEntity.pendingPlan))))
      return replyManaged(RESTRICTED_CONTEXT_REPLY)
    const safeHistory = this.buildSafeHistory(recentMessages, restricted, ownerMessageId)
    const initialDecision = await this.decideNextStep(conversationEntity, safeHistory, text, {
      projects: ownerMessageId ? await this.atlas?.projectNames() : undefined,
      trustApproval: Boolean(ownerMessageId),
    })
    if (pending && ownerMessageId && (initialDecision.approvesPlan || initialDecision.action === ConversationActionEnum.EXECUTE)) {
      const approvalReply = await this.atlas?.handle(text, ownerMessageId, requesterId, { ...turn, approval: true, commandsOnly: true })
      if (approvalReply) return replyManaged(approvalReply)
    }
    if (initialDecision.action === ConversationActionEnum.PROJECT) {
      const intent = initialDecision.projectIntent ?? ProjectIntentEnum.PLAN
      const projectReply = await this.atlas?.handle(text, ownerMessageId, requesterId, {
        ...turn,
        routed: intent,
        projectSlug: initialDecision.projectSlug,
        development: intent === ProjectIntentEnum.PLAN,
      })
      return replyManaged(projectReply ?? PROJECT_MANAGER_UNAVAILABLE_REPLY)
    }
    if (ownerMessageId && initialDecision.action === ConversationActionEnum.PROPOSE_PLAN && initialDecision.development) {
      const proposal = await this.atlas?.handle(text, ownerMessageId, requesterId, { ...turn, development: true })
      if (proposal) return replyManaged(proposal)
    }
    if (pending && initialDecision.action === ConversationActionEnum.EXECUTE)
      return replyManaged('Ainda não autorizei a execução. Confira o plano e o código da demanda.')

    const conversationDecision = await this.consultSpecialistWhenNeeded(initialDecision, text)
    const taskId = await this.unitOfWork.run(() => this.applyDecision(conversationEntity, conversationDecision))
    return ConversationReplyDTO.fromDecision(conversationEntity, conversationDecision, taskId)
  }

  // Para o dono, o James vê o histórico inteiro (escolha dele). Para os demais, mensagens de projeto profissional somem.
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
    { projects, trustApproval }: { projects?: string[]; trustApproval: boolean },
  ): Promise<ConversationDecisionType> {
    const agentExecutionResult = await this.conversationalAgent.execute({
      message: text,
      history: recentMessages.map((conversationMessageEntity) => mapConversationTurn(conversationMessageEntity)),
      pendingPlan: conversationEntity.pendingPlan,
      projects,
    })
    const decision = agentExecutionResult.output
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

  // Fora da transação: o especialista pode levar um minuto pesquisando. A resposta dele é a que o solicitante recebe.
  private async consultSpecialistWhenNeeded(conversationDecision: ConversationDecisionType, text: string): Promise<ConversationDecisionType> {
    const { action, specialist, question } = conversationDecision
    if (action !== ConversationActionEnum.CONSULT || !specialist) return conversationDecision
    const agentExecutionResult = await this.findSpecialistAgent(specialist).execute({ question: question?.trim() || text })
    return { ...conversationDecision, reply: agentExecutionResult.output }
  }

  private findSpecialistAgent(specialist: SpecialistEnum): StudyGuideAgent | MastersAdvisorAgent {
    return specialist === SpecialistEnum.MASTERS_ADVISOR ? this.mastersAdvisorAgent : this.studyGuideAgent
  }

  private async applyDecision(conversationEntity: ConversationEntity, conversationDecision: ConversationDecisionType): Promise<string | undefined> {
    const taskId = await this.applyAction(conversationEntity, conversationDecision)
    await this.conversationHistory.saveConversation(conversationEntity)
    await this.conversationHistory.appendMessage({
      conversationId: conversationEntity.id,
      role: ConversationMessageRoleEnum.ASSISTANT,
      text: conversationDecision.reply,
      taskId,
    })
    return taskId
  }

  private async applyAction(conversationEntity: ConversationEntity, conversationDecision: ConversationDecisionType): Promise<string | undefined> {
    if (conversationDecision.action === ConversationActionEnum.EXECUTE) {
      return this.startApprovedPlan(conversationEntity)
    }
    if (conversationDecision.action === ConversationActionEnum.PROPOSE_PLAN) {
      conversationEntity.proposePlan(conversationDecision.reply)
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

function mapConversationTurn(conversationMessageEntity: ConversationMessageEntity): ConversationTurnType {
  return { fromRequester: conversationMessageEntity.isFromRequester(), text: redactSecretText(conversationMessageEntity.text) }
}

// A decisão do modelo sozinha não autoriza o efeito. Uma ressalva depois do aceite exige outra rodada.
// Só a recuperação de planos legados (sem demanda no Atlas) exige o plano entre as últimas mensagens. No fluxo do Atlas, o "sim"
// aprova a versão pendente a qualquer momento, e o Atlas recusa se ela tiver mudado.
const PLAN_VIEW_WINDOW = 6

function isPlanStillInView(recentMessages: ConversationMessageEntity[], pendingPlan?: string): boolean {
  if (!pendingPlan) return false
  return recentMessages.slice(-PLAN_VIEW_WINDOW).some((message) => !message.isFromRequester() && message.text === pendingPlan)
}

function isExplicitApproval(text: string): boolean {
  const normalized = text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
  return /^(?:(?:sim|ok|beleza|fechado)[,\s]+)?(?:sim|ok|aprovado|aprovo(?: o plano)?|confirmo|fechado|bora|manda (?:ver|bala)|pode (?:seguir|executar|comecar|implementar)|segue(?: o plano)?|👍)[.!\s👍]*$/u.test(
    normalized,
  )
}
