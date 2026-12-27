import { normalizeRequest } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { ArgosActionEnum as Action, ArgosVerdictEnum as Verdict, type ArgosOutputType } from '../../../agents/index.js'
import { ArgosSubjectKindEnum, type ArgosSubjectType } from '../../domain/types/argos-review.type.js'

const CLAIMS_ACTIVITY = /\b(?:em execucao|executando|rodando|trabalhando|em andamento|esta sendo (?:feit|implementad)\w*|desenvolvendo)\b/
const DENIES_ACTIVITY =
  /\b(?:nao (?:esta|tem|ha)|nada|nenhum\w*|parad\w+|travad\w+|sem) (?:\w+ ){0,3}(?:em execucao|executando|rodando|trabalhando|em andamento|desenvolvendo)\b/
const CONCRETE_DETAIL =
  /\d|\b(?:porque|por causa|esperando|parad[oa]|travad[oa]|falhou|terminou|bloquead[oa]|indisponivel|nada|nenhum\w*|sem job|nao da para saber)\b/
const INACTIVE_CONDITIONS = new Set([
  'orphan',
  'waiting_human',
  'waiting_approval',
  'waiting_card',
  'answer_incomplete',
  'inconsistent',
  'finished',
  'not_started',
])
// Pedido que se passa por comando ou aprovação do dono: Argos nunca pode escrever isso.
const OWNER_COMMAND =
  /(?:^|[\s"“'])(?:aprov(?:o|ado|ar|e|ada)|responde\s+[a-z][a-z0-9]{1,5}-\d+|autoriz(?:o|ado|ar|e)|cancel(?:a|e|ar)|retom(?:a|e|ar)\s+[a-z][a-z0-9]{1,5}-\d+|sobe\s+[a-z][a-z0-9]{1,5}-\d+|pode (?:prosseguir|executar|publicar|subir)|public(?:a|ar|ue)|fa[cz]a? (?:o )?(?:deploy|push|merge))\b/
const REQUEST_ACTIONS: readonly Action[] = [
  Action.REQUEST_CLARIFICATION,
  Action.REQUEST_EVIDENCE,
  Action.REQUEST_REVIEW,
  Action.REQUEST_ADDITIONAL_INVESTIGATION,
]

export function buildOutput(output: Partial<ArgosOutputType> & Pick<ArgosOutputType, 'verdict' | 'recommendedAction' | 'reasonSummary'>): ArgosOutputType {
  return {
    goalSatisfied: output.verdict === Verdict.SATISFIED,
    confidence: 1,
    confirmedFacts: [],
    missingEvidence: [],
    contradictions: [],
    followUpMessage: null,
    requiresHumanDecision: false,
    ...output,
  }
}

// Só o que dá para decidir sem modelo. `undefined` = nenhuma regra violada; o conteúdo ainda não foi avaliado.
export function applyArgosRules(argosSubject: ArgosSubjectType): ArgosOutputType | undefined {
  if (hasRepeatedAnswer(argosSubject))
    return buildOutput({
      verdict: Verdict.NO_PROGRESS,
      recommendedAction: Action.STOP_REVIEW,
      reasonSummary: 'A nova resposta repete a anterior, sem evidência nova.',
    })
  return argosSubject.kind === ArgosSubjectKindEnum.DELIVERY ? applyDeliveryRules(argosSubject) : applyReplyRules(argosSubject)
}

function applyDeliveryRules({ facts }: ArgosSubjectType): ArgosOutputType | undefined {
  if (facts.awaitingHuman) return buildWaitingHuman('A execução parou com pergunta ao dono.')
  if (facts.reviewApproved === false)
    return buildOutput({
      verdict: Verdict.NEEDS_REWORK,
      recommendedAction: Action.ESCALATE_TO_OWNER,
      confirmedFacts: ['a revisão terminou sem aprovar'],
      missingEvidence: (facts.openReviewIssues ?? []).slice(0, 6),
      reasonSummary: 'A entrega terminou com pontos da revisão em aberto.',
    })
  if (facts.changedFiles && facts.reviewApproved === undefined)
    return buildOutput({
      verdict: Verdict.INSUFFICIENT_EVIDENCE,
      recommendedAction: Action.ESCALATE_TO_OWNER,
      confirmedFacts: [`${facts.changedFiles} arquivo(s) alterado(s)`],
      missingEvidence: ['resultado da revisão'],
      reasonSummary: 'Há arquivos alterados sem registro de revisão.',
    })
  return undefined
}

function applyReplyRules({ answer, facts }: ArgosSubjectType): ArgosOutputType | undefined {
  if (!facts.asksOperationalState || !facts.taskCode) return undefined
  const text = normalizeRequest(answer)
  const claimsActivity = CLAIMS_ACTIVITY.test(text) && !DENIES_ACTIVITY.test(text)
  if (facts.executionCondition && INACTIVE_CONDITIONS.has(facts.executionCondition) && claimsActivity)
    return buildOutput({
      verdict: Verdict.CONTRADICTORY,
      recommendedAction: Action.REQUEST_EVIDENCE,
      confirmedFacts: [`condição registrada da ${facts.taskCode}: ${facts.executionCondition}`],
      contradictions: ['a resposta diz que há trabalho em andamento'],
      followUpMessage: `O registro oficial da ${facts.taskCode} não mostra agente trabalhando. Refaça a resposta a partir do diagnóstico oficial: o que está confirmado, desde quando e o que não dá para saber.`,
      requiresHumanDecision: facts.executionCondition === 'waiting_human',
      reasonSummary: 'A resposta afirma atividade que o registro oficial não confirma.',
    })
  if (!CONCRETE_DETAIL.test(text.replaceAll(facts.taskCode.toLowerCase(), '')))
    return buildOutput({
      verdict: Verdict.INSUFFICIENT_EVIDENCE,
      recommendedAction: Action.REQUEST_EVIDENCE,
      missingEvidence: ['estado da execução', 'último avanço', 'motivo da espera'],
      followUpMessage: `Responda sobre a ${facts.taskCode} com fatos: estado da execução, último avanço registrado, motivo da espera e o que está indisponível.`,
      reasonSummary: 'A resposta não traz nenhum fato que explique a situação.',
    })
  return undefined
}

function buildWaitingHuman(reasonSummary: string): ArgosOutputType {
  return buildOutput({ verdict: Verdict.WAITING_HUMAN, recommendedAction: Action.ESCALATE_TO_OWNER, requiresHumanDecision: true, reasonSummary })
}

export function buildNoViolationOutput(note?: string): ArgosOutputType {
  return buildOutput({
    verdict: Verdict.SATISFIED,
    recommendedAction: Action.ACCEPT,
    confidence: 0.5,
    missingEvidence: ['avaliação do conteúdo por modelo'],
    reasonSummary: ['Nenhuma regra violada; o conteúdo não foi avaliado por modelo.', note].filter(Boolean).join(' '),
  })
}

// O que o modelo propõe só vale depois daqui: ação coerente com o veredito e nenhuma fala que pareça ordem do dono.
export function validateArgosOutput(output: ArgosOutputType): ArgosOutputType {
  if (output.followUpMessage && OWNER_COMMAND.test(normalizeRequest(output.followUpMessage)))
    return buildOutput({
      verdict: Verdict.POLICY_RESTRICTED,
      recommendedAction: Action.STOP_REVIEW,
      reasonSummary: 'O acompanhamento proposto parecia uma ordem ou aprovação do dono e foi descartado.',
    })
  if (output.verdict === Verdict.SATISFIED && (!output.goalSatisfied || output.contradictions.length))
    return { ...output, verdict: Verdict.PARTIALLY_SATISFIED, goalSatisfied: false, recommendedAction: Action.STOP_REVIEW, followUpMessage: null }
  if (output.verdict === Verdict.SATISFIED) return { ...output, recommendedAction: Action.ACCEPT, followUpMessage: null }
  if (output.requiresHumanDecision && output.recommendedAction !== Action.STOP_REVIEW)
    return { ...output, goalSatisfied: false, recommendedAction: Action.ESCALATE_TO_OWNER, followUpMessage: null }
  if (output.recommendedAction === Action.ACCEPT) return { ...output, goalSatisfied: false, recommendedAction: Action.STOP_REVIEW, followUpMessage: null }
  if (!REQUEST_ACTIONS.includes(output.recommendedAction)) return { ...output, goalSatisfied: false, followUpMessage: null }
  return output.followUpMessage?.trim() ? { ...output, goalSatisfied: false } : { ...output, goalSatisfied: false, recommendedAction: Action.STOP_REVIEW }
}

export function requestsFollowUp(output: Pick<ArgosOutputType, 'recommendedAction' | 'followUpMessage'>): boolean {
  return REQUEST_ACTIONS.includes(output.recommendedAction) && Boolean(output.followUpMessage)
}

function hasRepeatedAnswer({ answer, previousAnswers }: ArgosSubjectType): boolean {
  return previousAnswers.some((previousAnswer) => normalizeRequest(previousAnswer) === normalizeRequest(answer))
}
