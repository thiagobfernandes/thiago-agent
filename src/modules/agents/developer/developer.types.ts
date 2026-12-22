import type { HandoffAnswerType, HandoffRequestType } from '../technical-handoff.schema.js'
import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import type { ReviewIssueType } from '../reviewer/reviewer.types.js'
import type { ExecutionPlanType } from '../supervisor/supervisor.types.js'
import { DeveloperDefinition } from './developer.definition.js'

export type SupervisorReadingType = NonNullable<ExecutionPlanType['readings']>[number] & { changedSincePlan?: boolean }

export type DeveloperInputType = {
  request: string
  executionPlan: ExecutionPlanType
  reviewIssues: ReviewIssueType[]
  // changedSincePlan undefined = não conferido (sem workspace ou sem o serviço de conferência).
  supervisorReadings?: SupervisorReadingType[]
  supervisorAnswer?: HandoffAnswerType & { question: string }
  reviewerQuestion?: HandoffRequestType
}
export type DeveloperReportType = AgentOutputType<typeof DeveloperDefinition>
export type DeveloperAttachmentType = NonNullable<DeveloperReportType['attachments']>[number]
export type DeveloperMessageType = NonNullable<DeveloperReportType['messages']>[number]
export type DeveloperVerificationType = NonNullable<DeveloperReportType['verification']>
export type ReviewResponseType = NonNullable<DeveloperReportType['reviewResponses']>[number]
