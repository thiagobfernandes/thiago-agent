import { DemandMessageIntentEnum } from '../../domain/enums/demand-message-intent.enum.js'
import { TaskManager } from './task-manager.service.js'
import { Operation } from '../../../../shared/agent-kit/domain/operation-policy.js'

// Texto sem acento antes de comparar: em JS o \b não vê fronteira depois de letra acentuada ("só a API").
const NEW_OBJECTIVE = /\b(?:nova|outra) (?:demanda|tarefa)\b|\bpedido (?:novo|separado)\b|\bseparadamente\b|\ba parte\b/
const WITHDRAWAL = /\bnao (?:altere|alterar|mexa|mexer|toque|tocar|mude|mudar|modifique|modificar|edite|editar)\b/
const DETAIL_QUESTION = /\b(?:cade|detalh\w*|resum\w*|mostr\w*|explic\w*|quais|como (?:esta|ficou|anda))\b/
const NOTE = /^(?:pra constar|para constar|so (?:pra|para) (?:sua )?informacao|fyi|obs\b|nota\b|lembrando que|informando que)/
const ADJUSTMENT_MARKER =
  /\b(?:so|apenas|somente|inclu\w*|acrescent\w*|tir[ae]|remov\w*|troc\w*|mud[ae]\w*|ajust\w*|em vez|tambem|alem disso|sem (?:o|a|os|as)|nao precisa|prefiro|mas)\b/

function normalizeMessage(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
}

export function isNewObjective(text: string): boolean {
  return NEW_OBJECTIVE.test(normalizeMessage(text))
}

// Classificação vigente (texto, sem modelo) até a migração de RM-012. Com referência explícita (código da demanda), verbo de
// mudança é ajuste dela e verbo de análise é consulta. Só com o foco da conversa, precisa de marca de ajuste; sem marca é
// pedido novo, para uma demanda nova no mesmo projeto continuar possível.
export function classifyDemandMessage(text: string, explicitReference: boolean): DemandMessageIntentEnum {
  const message = normalizeMessage(text)
  if (NEW_OBJECTIVE.test(message)) return DemandMessageIntentEnum.NEW_REQUEST
  if (WITHDRAWAL.test(message)) return DemandMessageIntentEnum.WITHDRAWAL
  if (DETAIL_QUESTION.test(message)) return DemandMessageIntentEnum.QUESTION
  if (NOTE.test(message)) return DemandMessageIntentEnum.NOTE
  if (ADJUSTMENT_MARKER.test(message)) return DemandMessageIntentEnum.ADJUSTMENT
  if (message.endsWith('?')) return DemandMessageIntentEnum.QUESTION
  if (!explicitReference) return DemandMessageIntentEnum.NEW_REQUEST
  return TaskManager.classify(text) === Operation.Development ? DemandMessageIntentEnum.ADJUSTMENT : DemandMessageIntentEnum.QUESTION
}

// Repositórios do projeto que a mensagem cita, pelo nome inteiro ou por uma parte que não é o nome do projeto ("o front").
export function findWithdrawnRepositories(text: string, repositories: string[], projectSlug: string): string[] {
  const message = text.toLowerCase()
  const projectTokens = new Set(projectSlug.toLowerCase().split(/[-_.]/))
  return repositories.filter((repository) => {
    const tokens = [
      repository.toLowerCase(),
      ...repository
        .toLowerCase()
        .split(/[-_.]/)
        .filter((token) => token.length > 2 && !projectTokens.has(token)),
    ]
    return tokens.some((token) => new RegExp('(?:^|[^a-z0-9])' + escapeRegExp(token) + '(?:$|[^a-z0-9])').test(message))
  })
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
