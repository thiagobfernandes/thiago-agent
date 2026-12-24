import { AgentUsageLimitError } from '../../../../shared/agent-kit/domain/agent-usage-limit.error.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { TaskFailureKindEnum } from '../../domain/enums/task-failure-kind.enum.js'
import { TransientStepError, UncertainStepError } from '../workflows/workflow-journal.js'
import { AUTO_RETRYABLE_FAILURES, classifyTaskFailure } from './task-failure.classifier.js'

describe('classifyTaskFailure', () => {
  it.each([
    [new AgentUsageLimitError(), TaskFailureKindEnum.USAGE_LIMIT],
    [new UncertainStepError(), TaskFailureKindEnum.INTERRUPTED],
    [new TransientStepError('offline'), TaskFailureKindEnum.INTEGRATION],
    [new DomainException('run-agent-developer', 'invalid structured output', 'x', ExceptionStatusEnum.INTERNAL), TaskFailureKindEnum.INVALID_OUTPUT],
    [new Error('[\n  {\n    "code": "invalid_type",\n    "path": ["result"]\n  }\n]'), TaskFailureKindEnum.INVALID_OUTPUT],
    [new DomainException('run-agent-developer', 'error_max_budget_usd', 'x', ExceptionStatusEnum.INTERNAL), TaskFailureKindEnum.BUDGET_EXCEEDED],
    [
      new DomainException('run-agent-supervisor', 'error_max_turns', 'Reached maximum number of turns (15)', ExceptionStatusEnum.INTERNAL),
      TaskFailureKindEnum.TURN_LIMIT,
    ],
    [new Error('Execução fora do escopo aprovado'), TaskFailureKindEnum.CONFIGURATION],
    [new Error('Claude Code process exited with code 1'), TaskFailureKindEnum.AGENT_ERROR],
  ])('should classify %s', (error, kind) => {
    expect(classifyTaskFailure(error)).toBe(kind)
  })

  it('should leave to the owner the failures another attempt cannot fix or that may have left an external effect', () => {
    expect(AUTO_RETRYABLE_FAILURES.has(TaskFailureKindEnum.CONFIGURATION)).toBe(false)
    expect(AUTO_RETRYABLE_FAILURES.has(TaskFailureKindEnum.INTERRUPTED)).toBe(false)
    expect(AUTO_RETRYABLE_FAILURES.has(TaskFailureKindEnum.BUDGET_EXCEEDED)).toBe(false)
    expect(AUTO_RETRYABLE_FAILURES.has(TaskFailureKindEnum.TURN_LIMIT)).toBe(false)
    expect(AUTO_RETRYABLE_FAILURES.has(TaskFailureKindEnum.INVALID_OUTPUT)).toBe(true)
  })
})
