import type { DeveloperAgent } from '../../../../agents/index.js'
import { createAgentNode } from '../../../../../shared/agent-kit/application/workflow/agent-node.factory.js'
import { buildAnswerForRequester, buildDeveloperUpdate } from '../handoff-updates.js'
import type { TaskExecutionStateType } from '../task-execution.state.js'
import { withAdvisorAnswers } from '../task-messages.js'
import { buildAgentContext, requireStateField } from '../task-state.js'
import { HandoffAgentEnum, findCurrentSupervisorAnswer, findPendingHandoff } from '../technical-handoff.js'
import { withGeneratedAttachments } from '../visual-delivery.js'

export function buildDeveloperNode(agent: DeveloperAgent) {
  return createAgentNode({
    agent,
    mapContext: buildAgentContext,
    mapInput: (state: TaskExecutionStateType) => ({
      request: withAdvisorAnswers(state.request, state),
      executionPlan: requireStateField(state.executionPlan, 'executionPlan'),
      reviewIssues: state.reviewVerdict?.issues ?? [],
      supervisorReadings: state.supervisorReadings,
      supervisorAnswer: buildAnswerForRequester(findCurrentSupervisorAnswer(state)),
      reviewerQuestion: findPendingHandoff(state)?.to === HandoffAgentEnum.DEVELOPER ? findPendingHandoff(state) : undefined,
    }),
    mapOutput: (result, state) => buildDeveloperUpdate(withGeneratedAttachments(result), result.executionId, result.costUsd, state),
  })
}
