export enum ModelPolicyEnum {
  COMPLEXITY = 'complexity',
  PRINCIPAL = 'principal',
}

export enum ModelDecisionReasonEnum {
  DEFINITION_MODEL = 'definition_model',
  POLICY_DISABLED = 'policy_disabled',
  ECONOMY_DEFINITION = 'economy_definition',
  SUPPORT_BY_COMPLEXITY = 'support_by_complexity',
  PRINCIPAL_BY_COMPLEXITY = 'principal_by_complexity',
  RISK_ELEVATED = 'risk_elevated',
  PRINCIPAL_ROLE = 'principal_role',
  DEVELOPER_EXPERIMENT = 'developer_experiment',
  UNSCOPED = 'unscoped',
}

export type ModelDecisionType = {
  policy: ModelPolicyEnum
  complexity?: 'low' | 'medium' | 'high'
  complexitySource?: 'plan' | 'operation'
  reason: ModelDecisionReasonEnum
}
