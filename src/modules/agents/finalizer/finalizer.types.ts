import type { ReviewIssueType } from '../reviewer/reviewer.types.js'

export type FinalizerInputType = {
  request: string
  // Por que o trabalho foi feito, segundo o plano.
  planSummary?: string
  developerSummary: string
  changedFiles: string[]
  openReviewIssues: ReviewIssueType[]
  documentationSummary: string
  verificationNote?: string
  // Peça visual: o que o sistema realmente vai enviar, no lugar do que o plano pedia de arquivos.
  visualDeliveryNote?: string
}
