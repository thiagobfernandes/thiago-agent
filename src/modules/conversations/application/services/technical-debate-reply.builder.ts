import { DebatePerspectiveEnum } from '../../../agents/index.js'
import type { DebateSynthesisOutputType } from '../../../agents/index.js'

// O campo do James é sugestão: o debate só abre se a própria mensagem pede discussão entre agentes. "O que é Kafka?" não abre.
const EXPLICIT_DEBATE_REQUEST = /\b(?:debat\w*|discut\w*|reún\w*|reun\w*|segunda opini\w*|opini(?:ão|ões) d[ao] (?:equipe|time))\b/i

export const DEBATE_DISABLED_REPLY =
  'A discussão entre os agentes técnicos ainda está desligada: ela só entra depois de ser avaliada. Posso te dar a minha visão agora, ou você me pede para montar um plano.'
export const DEBATE_FAILED_REPLY = 'Não consegui reunir posições suficientes da equipe técnica agora. Nada foi alterado. Quer que eu te dê a minha visão?'
const DEBATE_CLOSING = 'É só uma recomendação: nada foi alterado nem publicado. Se quiser implementar, me pede e eu monto o plano para você aprovar.'

const PERSPECTIVE_LABELS: Record<DebatePerspectiveEnum, string> = {
  [DebatePerspectiveEnum.ARCHITECTURE]: 'arquitetura (Supervisor)',
  [DebatePerspectiveEnum.IMPLEMENTATION]: 'implementação (Developer)',
  [DebatePerspectiveEnum.RISK]: 'riscos (Reviewer)',
}

export function isExplicitDebateRequest(text: string): boolean {
  return EXPLICIT_DEBATE_REQUEST.test(text)
}

export function buildDebateReply(debateSynthesis: DebateSynthesisOutputType, missingPerspectives: DebatePerspectiveEnum[]): string {
  return [
    `Recomendação da equipe técnica${debateSynthesis.consensus ? '' : ' (sem consenso)'}: ${debateSynthesis.recommendation}`,
    buildListBlock('Premissas', debateSynthesis.assumptions),
    buildListBlock('Divergências', debateSynthesis.divergences),
    buildListBlock(
      'Alternativas',
      debateSynthesis.alternatives.map((alternative) => `${alternative.option}: ${alternative.when}`),
    ),
    `Próximo passo possível: ${debateSynthesis.nextStep}`,
    missingPerspectives.length
      ? `Análise parcial: faltou a visão de ${missingPerspectives.map((perspective) => PERSPECTIVE_LABELS[perspective]).join(' e ')}.`
      : '',
    DEBATE_CLOSING,
  ]
    .filter(Boolean)
    .join('\n\n')
}

function buildListBlock(title: string, items: string[]): string {
  if (!items.length) return ''
  return [title + ':', ...items.map((item) => `• ${item}`)].join('\n')
}
