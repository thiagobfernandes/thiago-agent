import { Operation, type ExecutionPolicy } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { TaskExecutionNodeEnum } from '../../domain/enums/task-execution-node.enum.js'
import { buildStepJournalKey, mayStepWrite } from './step-journal-policy.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

function buildPolicy(operation: Operation, fetch?: boolean): ExecutionPolicy {
  return { slug: 'p', professional: false, confidential: false, operation, complexity: 'low', approved: true, repositories: [], fetch }
}

describe('step journal policy', () => {
  it('should let the Developer write only when the operation grants write, docs, test or fetch', () => {
    expect(mayStepWrite(TaskExecutionNodeEnum.DEVELOPER, buildPolicy(Operation.Development))).toBe(true)
    expect(mayStepWrite(TaskExecutionNodeEnum.DEVELOPER, buildPolicy(Operation.Documentation))).toBe(true)
    expect(mayStepWrite(TaskExecutionNodeEnum.DEVELOPER, buildPolicy(Operation.Validation))).toBe(true)
    expect(mayStepWrite(TaskExecutionNodeEnum.DEVELOPER, buildPolicy(Operation.Research))).toBe(false)
    expect(mayStepWrite(TaskExecutionNodeEnum.DEVELOPER, buildPolicy(Operation.Research, true))).toBe(true)
  })

  it('should always treat Documentation as writing and the other steps as read-only', () => {
    expect(mayStepWrite(TaskExecutionNodeEnum.DOCUMENTATION, buildPolicy(Operation.Research))).toBe(true)
    for (const node of [TaskExecutionNodeEnum.SUPERVISOR, TaskExecutionNodeEnum.REVIEWER, TaskExecutionNodeEnum.FINALIZER, TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT])
      expect(mayStepWrite(node, buildPolicy(Operation.Development))).toBe(false)
  })

  it('should keep the journal key format used by tasks already in progress', () => {
    const state = { reviewRounds: 2, questionRounds: 1, developerReport: { technicalQuestion: 'dúvida' } } as unknown as TaskExecutionStateType

    expect(buildStepJournalKey(TaskExecutionNodeEnum.DEVELOPER, state)).toBe('developer:2:1:true')
  })
})
