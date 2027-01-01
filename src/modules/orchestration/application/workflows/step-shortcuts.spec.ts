import { Operation, type ExecutionPolicy } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import { TaskExecutionNodeEnum } from '../../domain/enums/task-execution-node.enum.js'
import { findStepShortcut } from './step-shortcuts.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

function buildPolicy(operation: Operation, extra: Partial<ExecutionPolicy> = {}): ExecutionPolicy {
  return { slug: 'p', professional: false, confidential: false, operation, complexity: 'low', approved: true, repositories: [], ...extra }
}

const state = { trelloCardId: 'card-1', developerReport: { summary: 'feito', changedFiles: [] }, reviewVerdict: { approved: true, issues: [] } } as unknown as TaskExecutionStateType

describe('findStepShortcut', () => {
  it('should answer every step of a card-only management demand without a model', () => {
    const policy = buildPolicy(Operation.Management, { cardOnly: true })

    expect(findStepShortcut(TaskExecutionNodeEnum.SUPERVISOR, state, policy)?.executionPlan?.track).toBe(ExecutionTrackEnum.TEXT_DELIVERY)
    expect(findStepShortcut(TaskExecutionNodeEnum.DEVELOPER, state, policy)?.developerReport?.changedFiles).toEqual([])
    expect(findStepShortcut(TaskExecutionNodeEnum.FINALIZER, state, policy)?.finalMessage).toBe('Cartão confirmado no Trello · card-1')
  })

  it('should stop a confidential non-technical plan with the restricted-scope question', () => {
    const shortcut = findStepShortcut(TaskExecutionNodeEnum.SUPERVISOR, state, buildPolicy(Operation.Prospecting, { confidential: true }))

    expect(shortcut?.executionPlan?.blockingQuestions).toEqual(['A prospecção requer dados públicos. Remova informações restritas do escopo.'])
  })

  it('should write the confidential final message locally', () => {
    const shortcut = findStepShortcut(TaskExecutionNodeEnum.FINALIZER, state, buildPolicy(Operation.Development, { confidential: true }))

    expect(shortcut).toEqual({ finalMessage: expect.stringContaining('feito'), totalCostUsd: 0 })
  })

  it('should let the step run when no shortcut applies', () => {
    expect(findStepShortcut(TaskExecutionNodeEnum.SUPERVISOR, state, buildPolicy(Operation.Development, { confidential: true }))).toBeUndefined()
    expect(findStepShortcut(TaskExecutionNodeEnum.DEVELOPER, state, buildPolicy(Operation.Development))).toBeUndefined()
  })
})
