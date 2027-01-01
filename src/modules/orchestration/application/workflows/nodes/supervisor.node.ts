import type { SupervisorAgent } from '../../../../agents/index.js'
import { createAgentNode } from '../../../../../shared/agent-kit/application/workflow/agent-node.factory.js'
import { parseRequestEnvelope } from '../../../../../shared/agent-kit/domain/request-envelope.js'
import { ExecutionTrackEnum } from '../../../../agents/index.js'
import { requiresProjectCard } from '../../routing/track-route.registry.js'
import { UNTRACKED_DEVELOPMENT } from '../../routing/track-routing.js'
import { buildSupervisorAnswerUpdate, buildSupervisorRequest } from '../handoff-updates.js'
import type { TaskExecutionStateType } from '../task-execution.state.js'
import { buildQuestionsMessage, withAdvisorAnswers } from '../task-messages.js'
import { buildAgentContext } from '../task-state.js'
import { HandoffAgentEnum, findPendingHandoff } from '../technical-handoff.js'

export function buildSupervisorNode(agent: SupervisorAgent) {
  return createAgentNode({
    agent,
    mapContext: buildAgentContext,
    mapInput: (state: TaskExecutionStateType) => ({ request: withAdvisorAnswers(buildSupervisorRequest(state), state) }),
    mapOutput: (result, state) => {
      const pendingHandoff = findPendingHandoff(state)
      const followUp = pendingHandoff?.to === HandoffAgentEnum.SUPERVISOR
      const track = followUp ? state.executionPlan?.track : parseRequestEnvelope(state.request).studyPlan ? ExecutionTrackEnum.LEARNING_ROADMAP : undefined
      const plan = track ? { ...result.output, track } : result.output
      if (followUp) return buildSupervisorAnswerUpdate(pendingHandoff, plan, result, state)
      if (requiresProjectCard(plan.track) && !state.trelloCardId && !plan.blockingQuestions.length) {
        return {
          needsProjectPlan: true,
          executionPlan: { ...plan, blockingQuestions: [UNTRACKED_DEVELOPMENT] },
          totalCostUsd: result.costUsd,
          finalMessage: UNTRACKED_DEVELOPMENT,
        }
      }
      return {
        needsProjectPlan: false,
        executionPlan: plan,
        planVersion: state.planVersion + 1,
        questionRounds: state.questionRounds,
        totalCostUsd: result.costUsd,
        ...buildQuestionsMessage(plan.blockingQuestions),
      }
    },
  })
}
