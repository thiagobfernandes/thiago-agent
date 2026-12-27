import { normalizeRequest } from '../../../../shared/agent-kit/domain/operation-policy.js'
import type { HumanDecisionOptionType, HumanDecisionType } from '../../domain/types/human-decision.type.js'

const BULLET_OPTION = /^\s*•\s*([^:\n]+):/gm
const LETTERED_OPTION =
  /(?:^|[\s(])(?:op[cç][aã]o\s+([A-Z]|\d{1,2})\s*[:—–)-]|([A-Z])\)\s)\s*([^\n]*?)(?=[\s,;.]+(?:ou\s+)?(?:op[cç][aã]o\s+(?:[A-Z]|\d{1,2})\s*[:—–)-]|[A-Z]\)\s)|\n|$)/giu
const OPTION_LABEL_LIMIT = 160
const QUESTION_FINGERPRINT_LENGTH = 60

const PICKED_OPTION = /\b(?:opcao|alternativa|letra)\s+([a-z]|\d{1,2})\b/g
const SINGLE_KEY = /^([a-z]|\d{1,2})[.!)]*$/
const AFFIRMATION =
  /^(?:(?:sim|ok|okay|beleza|certo|claro|isso|fechado|confirmo|confirmado|aprovo|aprovado|bora|pode|segue|siga|manda ver|manda bala|vai)\b[\s,.!]*)+(?:(?:prosseguir|seguir|continuar|fazer|ir|executar|em frente|assim|isso)\b[\s,.!]*)*$/
const CONTINUE = /^(?:pode )?(?:continu[ae]r?|sig[ao]|segu[ei]r?|retom[ae]r?)\b(?: (?:de onde parou|dai|com isso|em frente|a tarefa|por favor))*[\s.!]*$/
const REFUSAL = /^(?:nao|negativo|melhor nao)[\s.!]*$/
const DELEGATION =
  /^(?:(?:pode )?(?:decid[ae]r?|escolh[ae]r?)(?: (?:voce|vc|por mim|o melhor|a melhor|como achar melhor))+|voce decide|vc decide|tanto faz|segue com o padrao)[\s.!]*$/

export enum HumanAnswerKindEnum {
  OPTION = 'option',
  AFFIRMATION = 'affirmation',
  CONTINUE = 'continue',
  REFUSAL = 'refusal',
  DELEGATION = 'delegation',
  INSTRUCTION = 'instruction',
}

// Alternativas que a própria pergunta oferece: "• nome: efeito" (transferência técnica) ou "Opção A: ..." / "A) ..." escritas pelo agente.
export function extractDecisionOptions(question: string): HumanDecisionOptionType[] {
  const bullets = [...question.matchAll(BULLET_OPTION)].map((match, index) => ({ key: String(index + 1), label: match[1].trim().slice(0, OPTION_LABEL_LIMIT) }))
  if (bullets.length > 1) return bullets
  const lettered = [...question.matchAll(LETTERED_OPTION)].map((match) => ({
    key: (match[1] ?? match[2]).toUpperCase(),
    label: match[3].trim().slice(0, OPTION_LABEL_LIMIT),
  }))
  return lettered.length > 1 ? lettered : []
}

export function classifyHumanAnswer(text: string): HumanAnswerKindEnum {
  const normalized = normalizeRequest(text)
  if (findPickedKeys(normalized).length) return HumanAnswerKindEnum.OPTION
  if (DELEGATION.test(normalized)) return HumanAnswerKindEnum.DELEGATION
  if (REFUSAL.test(normalized)) return HumanAnswerKindEnum.REFUSAL
  if (CONTINUE.test(normalized)) return HumanAnswerKindEnum.CONTINUE
  if (AFFIRMATION.test(normalized)) return HumanAnswerKindEnum.AFFIRMATION
  return HumanAnswerKindEnum.INSTRUCTION
}

// Motivo para não aplicar a resposta. "Sim" não escolhe entre alternativas, e opção que não existe não vira decisão.
export function findAnswerAmbiguity(text: string, humanDecision: Pick<HumanDecisionType, 'options'>): string | undefined {
  const keys = humanDecision.options.map((option) => option.key)
  const kind = classifyHumanAnswer(text)
  if (kind === HumanAnswerKindEnum.OPTION && keys.length) {
    const picked = findPickedKeys(normalizeRequest(text))
    const isBareChoice = normalizeRequest(text).split(' ').length <= 3
    if (picked.some((key) => !keys.includes(key))) return 'essa opção não existe na pergunta'
    if (isBareChoice && picked.some((key) => keys.filter((candidate) => candidate === key).length > 1)) return 'há mais de uma pergunta com essa opção'
    return undefined
  }
  if ([HumanAnswerKindEnum.AFFIRMATION, HumanAnswerKindEnum.CONTINUE, HumanAnswerKindEnum.REFUSAL].includes(kind) && keys.length > 1)
    return 'a pergunta tem mais de uma alternativa'
  return undefined
}

export function isQuoteOf(quotedText: string | undefined, question: string): boolean {
  if (!quotedText) return false
  return normalizeRequest(quotedText).includes(normalizeRequest(question).slice(0, QUESTION_FINGERPRINT_LENGTH))
}

function findPickedKeys(normalized: string): string[] {
  const bare = SINGLE_KEY.exec(normalized)?.[1]
  if (bare) return [bare.toUpperCase()]
  return [...normalized.matchAll(PICKED_OPTION)].map((match) => match[1].toUpperCase())
}
