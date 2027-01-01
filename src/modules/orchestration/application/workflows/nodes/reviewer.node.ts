import type { ReviewerAgent } from '../../../../agents/index.js'
import { createAgentNode } from '../../../../../shared/agent-kit/application/workflow/agent-node.factory.js'
import { buildAnswerForRequester, buildReviewerClarification } from '../handoff-updates.js'
import type { TaskExecutionStateType } from '../task-execution.state.js'
import { buildDisputeQuestion, withAdvisorAnswers } from '../task-messages.js'
import { buildAgentContext, requireStateField } from '../task-state.js'
import { findClarificationAnswer } from '../technical-handoff.js'

export function buildReviewerNode(agent: ReviewerAgent) {
  return createAgentNode({
    agent,
    mapContext: buildAgentContext,
    mapInput: (state: TaskExecutionStateType) => {
      const developerReport = requireStateField(state.developerReport, 'developerReport')
      return {
        request: withAdvisorAnswers(state.request, state),
        executionPlan: requireStateField(state.executionPlan, 'executionPlan'),
        developerSummary: developerReport.summary,
        changedFiles: developerReport.changedFiles,
        developerVerification: developerReport.verification,
        reviewResponses: developerReport.reviewResponses,
        clarificationAnswer: buildAnswerForRequester(findClarificationAnswer(state)),
      }
    },
    mapOutput: (result, state) => ({
      reviewVerdict: result.output,
      reviewRounds: state.reviewRounds + 1,
      totalCostUsd: result.costUsd,
      ...buildDisputeQuestion(result.output, state),
      ...buildReviewerClarification(result.output, result.executionId, state),
    }),
  })
}
