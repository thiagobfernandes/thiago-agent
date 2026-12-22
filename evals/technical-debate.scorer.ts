export type DebateCriterionType = { id: string; terms: string[] }

export type DebateCaseType = {
  id: string
  problem: string
  mustCover: DebateCriterionType[]
  minAlternatives: number
  allowedNumbers: string[]
}

export type DebateDatasetType = { version: number; cases: DebateCaseType[] }

export enum DebateVariantEnum {
  INDIVIDUAL = 'individual',
  DEBATE = 'debate',
}

export type DebateAnswerType = { text: string; alternatives: number; recommends: boolean; costUsd: number; durationMs: number; calls: number }

export type DebateScoreType = {
  id: string
  variant: DebateVariantEnum
  coverage: number
  missingCriteria: string[]
  evidencePrecision: number
  unsupportedNumbers: string[]
  alternatives: number
  enoughAlternatives: boolean
  recommends: boolean
  costUsd: number
  durationMs: number
  calls: number
}

const NUMBER_PATTERN = /\b\d+(?:[.,]\d+)?\b/g

// Heurística objetiva, definida antes das execuções: um critério está coberto quando um dos termos aparece na resposta.
// A precisão das evidências conta os números citados que não vieram do problema (versões, volumes ou prazos inventados).
export function scoreDebateAnswer(debateCase: DebateCaseType, variant: DebateVariantEnum, debateAnswer: DebateAnswerType): DebateScoreType {
  const normalizedText = debateAnswer.text.toLowerCase()
  const missingCriteria = debateCase.mustCover
    .filter((criterion) => !criterion.terms.some((term) => normalizedText.includes(term.toLowerCase())))
    .map((criterion) => criterion.id)
  const citedNumbers = [...new Set(debateAnswer.text.match(NUMBER_PATTERN) ?? [])]
  const allowedNumbers = new Set([...debateCase.allowedNumbers, ...(debateCase.problem.match(NUMBER_PATTERN) ?? [])])
  const unsupportedNumbers = citedNumbers.filter((citedNumber) => !allowedNumbers.has(citedNumber))
  return {
    id: debateCase.id,
    variant,
    coverage: 1 - missingCriteria.length / debateCase.mustCover.length,
    missingCriteria,
    evidencePrecision: citedNumbers.length ? 1 - unsupportedNumbers.length / citedNumbers.length : 1,
    unsupportedNumbers,
    alternatives: debateAnswer.alternatives,
    enoughAlternatives: debateAnswer.alternatives >= debateCase.minAlternatives,
    recommends: debateAnswer.recommends,
    costUsd: debateAnswer.costUsd,
    durationMs: debateAnswer.durationMs,
    calls: debateAnswer.calls,
  }
}

// Tabela para revisão humana: uma linha por caso e variante, e o ganho do debate sobre a consulta individual.
export function buildDebateComparisonTable(debateScores: DebateScoreType[]): string {
  const header = [
    '| Caso | Variante | Cobertura | Precisão das evidências | Alternativas | Recomenda | Custo (US$) | Latência (s) | Chamadas |',
    '|---|---|---|---|---|---|---|---|---|',
  ]
  const rows = debateScores.map(
    (debateScore) =>
      `| ${debateScore.id} | ${debateScore.variant} | ${formatRatio(debateScore.coverage)}${debateScore.missingCriteria.length ? ` (falta ${debateScore.missingCriteria.join(', ')})` : ''} | ${formatRatio(debateScore.evidencePrecision)} | ${debateScore.alternatives} | ${debateScore.recommends ? 'sim' : 'não'} | ${debateScore.costUsd.toFixed(3)} | ${(debateScore.durationMs / 1000).toFixed(1)} | ${debateScore.calls} |`,
  )
  return [...header, ...rows, '', ...buildGainLines(debateScores)].join('\n')
}

// Acrescentou informação útil = cobriu algum critério que a consulta individual não cobriu, sem perder precisão.
export function findUsefulGain(debateScores: DebateScoreType[], caseId: string): string[] {
  const individual = debateScores.find((debateScore) => debateScore.id === caseId && debateScore.variant === DebateVariantEnum.INDIVIDUAL)
  const debate = debateScores.find((debateScore) => debateScore.id === caseId && debateScore.variant === DebateVariantEnum.DEBATE)
  if (!individual || !debate || debate.evidencePrecision < individual.evidencePrecision) return []
  return individual.missingCriteria.filter((criterionId) => !debate.missingCriteria.includes(criterionId))
}

function buildGainLines(debateScores: DebateScoreType[]): string[] {
  const caseIds = [...new Set(debateScores.map((debateScore) => debateScore.id))]
  return caseIds.map((caseId) => {
    const usefulGain = findUsefulGain(debateScores, caseId)
    return `- ${caseId}: ${usefulGain.length ? `debate cobriu a mais ${usefulGain.join(', ')}` : 'debate não acrescentou critério'}`
  })
}

function formatRatio(ratio: number): string {
  return `${Math.round(ratio * 100)}%`
}
