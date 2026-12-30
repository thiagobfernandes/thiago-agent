export enum AgentRoleEnum {
  CONVERSATIONAL = 'conversational',
  SUPERVISOR = 'supervisor',
  DEVELOPER = 'developer',
  REVIEWER = 'reviewer',
  DOCUMENTATION = 'documentation',
  FINALIZER = 'finalizer',
  LEARNING_PATH_ARCHITECT = 'learning_path_architect',
  STUDY_GUIDE = 'study_guide',
  MASTERS_ADVISOR = 'masters_advisor',
  PROJECT_MANAGER = 'project_manager',
  // Revisor independente: sem ferramentas, sem projeto e sem poder de decisão.
  ARGOS = 'argos',
  // Operador da máquina do dono: acesso total, só na rodada dele.
  MACHINE_OPERATOR = 'machine_operator',
}

// Únicos papéis em que `unrestricted` vale; nos outros a flag é ignorada (.claude/rules/09-james-acesso-irrestrito.md).
export const UNRESTRICTED_ROLES: ReadonlySet<AgentRoleEnum> = new Set([AgentRoleEnum.CONVERSATIONAL, AgentRoleEnum.MACHINE_OPERATOR])
