import type { DocumentationAgent } from '../../../../agents/index.js'
import { createAgentNode } from '../../../../../shared/agent-kit/application/workflow/agent-node.factory.js'
import type { TaskExecutionStateType } from '../task-execution.state.js'
import { buildAgentContext, requireStateField } from '../task-state.js'

export function buildDocumentationNode(agent: DocumentationAgent) {
  return createAgentNode({
    agent,
    mapContext: buildAgentContext,
    mapInput: (state: TaskExecutionStateType) => {
      const developerReport = requireStateField(state.developerReport, 'developerReport')
      return {
        request: state.request,
        developerSummary: developerReport.summary,
        changedFiles: developerReport.changedFiles,
      }
    },
    mapOutput: (result) => ({ documentationReport: result.output, totalCostUsd: result.costUsd }),
  })
}
