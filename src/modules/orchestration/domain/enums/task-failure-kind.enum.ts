export enum TaskFailureKindEnum {
  USAGE_LIMIT = 'usage_limit',
  INVALID_OUTPUT = 'invalid_output',
  INTERRUPTED = 'interrupted',
  INTEGRATION = 'integration',
  CONFIGURATION = 'configuration',
  BUDGET_EXCEEDED = 'budget_exceeded',
  TURN_LIMIT = 'turn_limit',
  REVIEW_EXHAUSTED = 'review_exhausted',
  AGENT_ERROR = 'agent_error',
}
