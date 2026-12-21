import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import type { ReviewIssueType } from '../reviewer/reviewer.types.js'
import type { ExecutionPlanType } from '../supervisor/supervisor.types.js'
import { DeveloperDefinition } from './developer.definition.js'

export type DeveloperInputType = {
  request: string
  executionPlan: ExecutionPlanType
  reviewIssues: ReviewIssueType[]
}
export type DeveloperReportType = AgentOutputType<typeof DeveloperDefinition>
export type DeveloperAttachmentType = NonNullable<DeveloperReportType['attachments']>[number]
export type DeveloperMessageType = NonNullable<DeveloperReportType['messages']>[number]
