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
  // Leitor econômico: lê arquivos a pedido de outro agente e devolve arquivo:linha. Só leitura, na pasta de quem pediu.
  BULK_READER = 'bulk_reader',
}

// Auxiliares chamados por outro agente via ferramenta: nunca recebem as ferramentas auxiliares (evita recursão).
export const HELPER_ROLES: ReadonlySet<AgentRoleEnum> = new Set([AgentRoleEnum.MACHINE_OPERATOR, AgentRoleEnum.BULK_READER])

// Únicos papéis em que `unrestricted` vale; nos outros a flag é ignorada (.claude/rules/09-james-acesso-irrestrito.md).
export const UNRESTRICTED_ROLES: ReadonlySet<AgentRoleEnum> = new Set([AgentRoleEnum.CONVERSATIONAL, AgentRoleEnum.MACHINE_OPERATOR])
