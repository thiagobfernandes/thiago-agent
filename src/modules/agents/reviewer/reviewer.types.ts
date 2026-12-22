import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import type { DeveloperVerificationType, ReviewResponseType } from '../developer/developer.types.js'
import type { ExecutionPlanType } from '../supervisor/supervisor.types.js'
import type { HandoffAnswerType } from '../technical-handoff.schema.js'
import { ReviewerDefinition } from './reviewer.definition.js'

export type ReviewerInputType = {
  request: string
  executionPlan: ExecutionPlanType
  developerSummary: string
  changedFiles: string[]
  developerVerification?: DeveloperVerificationType
  reviewResponses?: ReviewResponseType[]
  clarificationAnswer?: HandoffAnswerType & { question: string }
}
export type ReviewVerdictType = AgentOutputType<typeof ReviewerDefinition>
export type ReviewIssueType = ReviewVerdictType['issues'][number]
