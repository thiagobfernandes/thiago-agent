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
}
