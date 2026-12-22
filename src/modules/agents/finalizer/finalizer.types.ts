import type { ReviewIssueType } from '../reviewer/reviewer.types.js'

export type FinalizerInputType = {
  request: string
  developerSummary: string
  changedFiles: string[]
  openReviewIssues: ReviewIssueType[]
  documentationSummary: string
  verificationNote?: string
}
