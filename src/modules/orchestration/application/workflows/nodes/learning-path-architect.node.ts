import type { LearningPathArchitectAgent } from '../../../../agents/index.js'
import { createAgentNode } from '../../../../../shared/agent-kit/application/workflow/agent-node.factory.js'
import type { TaskExecutionStateType } from '../task-execution.state.js'
import { buildAgentContext, requireStateField } from '../task-state.js'

// Roadmap não passa por Reviewer/Documentation/Finalizer: não altera código e o próprio agente escreve a resposta.
export function buildLearningPathArchitectNode(agent: LearningPathArchitectAgent) {
  return createAgentNode({
    agent,
    mapContext: buildAgentContext,
    mapInput: (state: TaskExecutionStateType) => ({
      request: state.request,
      executionPlan: requireStateField(state.executionPlan, 'executionPlan'),
    }),
    mapOutput: (result) => ({ learningRoadmapReport: result.output, finalMessage: result.output.reply, totalCostUsd: result.costUsd }),
  })
}
