import type { FinalizerAgent } from '../../../../agents/index.js'
import { createAgentNode } from '../../../../../shared/agent-kit/application/workflow/agent-node.factory.js'
import type { TaskExecutionStateType } from '../task-execution.state.js'
import { buildDocumentationSummary } from '../task-messages.js'
import { buildAgentContext, buildStateVerificationNote, extractOpenReviewIssues, requireStateField } from '../task-state.js'
import { buildVisualDeliveryNote } from '../visual-delivery.js'

export function buildFinalizerNode(agent: FinalizerAgent) {
  return createAgentNode({
    agent,
    mapContext: buildAgentContext,
    mapInput: (state: TaskExecutionStateType) => {
      const developerReport = requireStateField(state.developerReport, 'developerReport')
      return {
        request: state.request,
        planSummary: state.executionPlan?.summary,
        developerSummary: developerReport.summary,
        changedFiles: developerReport.changedFiles,
        openReviewIssues: extractOpenReviewIssues(state),
        documentationSummary: buildDocumentationSummary(state.documentationReport),
        verificationNote: buildStateVerificationNote(state),
        visualDeliveryNote: buildVisualDeliveryNote(state),
      }
    },
    // O aviso sai do backend, não do modelo: entrega sem verificação nunca aparece como validada.
    mapOutput: (result, state) => ({
      finalMessage: [result.output, buildStateVerificationNote(state)].filter(Boolean).join('\n\n'),
      totalCostUsd: result.costUsd,
    }),
  })
}
