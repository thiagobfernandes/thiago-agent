export enum ProjectManagerModeEnum {
  PLAN = 'plan',
  ANSWER = 'answer',
  ROADMAP = 'roadmap',
}

export enum PlannedTaskTypeEnum {
  FEATURE = 'feature',
  BUG = 'bug',
  REFACTORING = 'refactoring',
  DOCUMENTATION = 'documentation',
  RESEARCH = 'research',
  INFRASTRUCTURE = 'infrastructure',
  TESTING = 'testing',
  TECHNICAL_DEBT = 'technical_debt',
  IMPROVEMENT = 'improvement',
}

export enum PlannedTaskPriorityEnum {
  CRITICAL = 'critical',
  HIGH = 'high',
  MEDIUM = 'medium',
  LOW = 'low',
}

export enum PlannedTaskAgentEnum {
  SUPERVISOR = 'supervisor',
  DEVELOPER = 'developer',
  REVIEWER = 'reviewer',
  DOCUMENTATION = 'documentation',
}

export enum TaskDecompositionEnum {
  SINGLE = 'single',
  CHECKLIST = 'checklist',
  PARENT_WITH_SUBTASKS = 'parent_with_subtasks',
  RELATED_SET = 'related_set',
}
