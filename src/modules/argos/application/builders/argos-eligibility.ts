import { normalizeRequest } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { type ArgosSubjectType, ArgosSubjectKindEnum } from '../../domain/types/argos-review.type.js'

const SMALL_TALK = /^(?:oi|ola|opa|e ai|bom dia|boa tarde|boa noite|obrigad[oa]|valeu|beleza|ok|certo|sim|nao|show|top|kk+|haha+)[!., ]*$/
const MIN_GOAL_LENGTH = 12
const ARGOS_AUTHOR = 'argos'

// Motivo para nem começar a avaliar. Consulta determinística, saudação e aviso de andamento não gastam revisão.
export function findExemptionReason({ kind, author, goal, answer }: ArgosSubjectType): string | undefined {
  if (author === ARGOS_AUTHOR) return 'autorrevisão'
  if (!answer.trim()) return 'sem resposta para avaliar'
  if (kind === ArgosSubjectKindEnum.DELIVERY) return undefined
  const request = normalizeRequest(goal)
  if (SMALL_TALK.test(request) || request.length < MIN_GOAL_LENGTH) return 'conversa simples'
  return undefined
}
