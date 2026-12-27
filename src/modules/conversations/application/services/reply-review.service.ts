import { Injectable } from '@nestjs/common'
import { normalizeRequest } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { ConversationActionEnum, ConversationIntentEnum, type ConversationDecisionType } from '../../../agents/index.js'
import { ArgosModeEnum, ArgosService, ArgosSubjectKindEnum, requestsFollowUp, type ArgosFactsType, type ArgosReviewType } from '../../../argos/index.js'
import { ExecutionDiagnosticsService } from '../../../execution-health/index.js'

const TASK_CODE = /\b[A-Z][A-Z0-9]{1,5}-\d{3,}\b/i
const OPERATIONAL_QUESTION = /\b(?:status|andamento|como (?:esta|ta|anda)|parad|travad|demora|rodando|execu|progresso|terminou|por ?que)/
const REVIEWED_INTENTS: readonly (ConversationIntentEnum | undefined)[] = [ConversationIntentEnum.QUESTION, ConversationIntentEnum.STATUS]

export type ReplyReviewType = {
  subjectId: string
  conversationId: string
  question: string
  decision: ConversationDecisionType
  professional: boolean
  isVisible: (evidence: string) => boolean
  // Rodada extra do James, só leitura: recebe o pedido do revisor e devolve uma decisão nova.
  askAgain: (reviewNote: string) => Promise<ConversationDecisionType | undefined>
}

// Só resposta informativa do James passa por revisão. O pedido do Argos vai marcado como revisão interna, nunca como fala do dono,
// e da nova rodada só o texto é aproveitado: ela não cria plano, não aprova e não executa.
@Injectable()
export class ReplyReviewService {
  constructor(
    private readonly argos: ArgosService,
    private readonly executionDiagnostics: ExecutionDiagnosticsService,
  ) {}

  async reviewReply(replyReview: ReplyReviewType): Promise<ConversationDecisionType> {
    const { decision } = replyReview
    if (this.argos.mode === ArgosModeEnum.OFF || !isInformative(decision)) return decision
    if (this.argos.mode === ArgosModeEnum.AUTO_REVIEW) return this.refineReply(replyReview)
    void this.reviewRound(replyReview, decision.reply, 1, [], [])
    return decision
  }

  private async refineReply(replyReview: ReplyReviewType): Promise<ConversationDecisionType> {
    let { decision } = replyReview
    const previousFollowUps: string[] = []
    const previousAnswers: string[] = []
    for (let round = 1; round <= this.argos.maxFollowUps + 1; round += 1) {
      const argosReview = await this.reviewRound(replyReview, decision.reply, round, previousFollowUps, previousAnswers)
      if (!argosReview || argosReview.goalSatisfied) return decision
      if (!requestsFollowUp(argosReview) || round > this.argos.maxFollowUps) return this.discloseGap(decision, argosReview)
      previousFollowUps.push(argosReview.followUpMessage as string)
      previousAnswers.push(decision.reply)
      const refined = await replyReview.askAgain(buildReviewNote(decision.reply, argosReview)).catch(() => undefined)
      if (!refined || !isInformative(refined)) return this.discloseGap(decision, argosReview)
      decision = { ...decision, reply: refined.reply }
    }
    return decision
  }

  private async reviewRound(
    { subjectId, conversationId, question, professional, isVisible }: ReplyReviewType,
    answer: string,
    round: number,
    previousFollowUps: string[],
    previousAnswers: string[],
  ): Promise<ArgosReviewType | undefined> {
    const { facts, evidence } = await this.collectEvidence(question)
    return this.argos.review({
      kind: ArgosSubjectKindEnum.REPLY,
      subjectId,
      budgetKey: facts.taskCode ?? 'conversation:' + conversationId,
      author: 'conversational',
      // Tarefa citada de projeto fora do foco: só as regras avaliam, nenhum modelo recebe a evidência.
      professional: professional || !isVisible(evidence),
      goal: question,
      answer,
      evidence,
      facts,
      round,
      previousFollowUps,
      previousAnswers,
    })
  }

  private async collectEvidence(question: string): Promise<{ facts: ArgosFactsType; evidence: string }> {
    const taskCode = TASK_CODE.exec(question)?.[0].toUpperCase()
    if (!taskCode) return { facts: {}, evidence: '' }
    try {
      const [executionCondition, evidence] = await Promise.all([
        this.executionDiagnostics.findCondition(taskCode),
        this.executionDiagnostics.describeTask(taskCode),
      ])
      return { facts: { taskCode, executionCondition, asksOperationalState: OPERATIONAL_QUESTION.test(normalizeRequest(question)) }, evidence }
    } catch {
      return { facts: { taskCode }, evidence: '' }
    }
  }

  // Resposta que contradiz o registro oficial não sai sozinha: o que está confirmado vai junto.
  private discloseGap(decision: ConversationDecisionType, argosReview: ArgosReviewType): ConversationDecisionType {
    if (!argosReview.contradictions.length) return decision
    const facts = argosReview.confirmedFacts.length ? argosReview.confirmedFacts.join('; ') : 'o registro oficial não confirma isso'
    return { ...decision, reply: `${decision.reply}\n\nConferi no registro oficial e isso não bate: ${facts}. Vale o registro.` }
  }
}

function isInformative(decision: ConversationDecisionType): boolean {
  return decision.action === ConversationActionEnum.REPLY && REVIEWED_INTENTS.includes(decision.intent)
}

function buildReviewNote(previousReply: string, argosReview: ArgosReviewType): string {
  return [
    '[Revisão interna automática. Não é mensagem do dono, não aprova nada e não pede ação.]',
    `Sua resposta anterior foi: ${previousReply}`,
    `O que falta: ${argosReview.followUpMessage}`,
    'Responda de novo à pergunta do dono, só com o que está confirmado, e diga o que não dá para saber. Não mencione esta revisão.',
  ].join('\n')
}
