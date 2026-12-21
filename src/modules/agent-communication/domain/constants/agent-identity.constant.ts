export type AgentIdentityType = { name: string; title: string; emoji: string }

export const SYSTEM_SENDER_ID = 'system'
export const OWNER_SENDER_ID = 'owner'

// Uma única aplicação Slack: a identidade de cada agente vai no texto, sem depender de chat:write.customize.
export const AGENT_IDENTITIES: Readonly<Record<string, AgentIdentityType>> = {
  project_manager: { name: 'Atlas', title: 'Project Manager', emoji: '🧑‍💼' },
  supervisor: { name: 'Supervisor', title: 'Tech Lead', emoji: '🧠' },
  developer: { name: 'Developer', title: 'Software Engineer', emoji: '💻' },
  reviewer: { name: 'Reviewer', title: 'Code Reviewer', emoji: '🔍' },
  documentation: { name: 'Documentation', title: 'Technical Writer', emoji: '📝' },
  finalizer: { name: 'Finalizer', title: 'Delivery Manager', emoji: '📦' },
  conversational: { name: 'James', title: 'Personal Assistant', emoji: '🤵' },
  [OWNER_SENDER_ID]: { name: 'Product Owner', title: 'Product Owner', emoji: '👤' },
  [SYSTEM_SENDER_ID]: { name: 'NOUS', title: 'Sistema', emoji: '⚙️' },
}

export function findAgentIdentity(agentId: string): AgentIdentityType {
  return AGENT_IDENTITIES[agentId] ?? { name: agentId, title: 'Agente', emoji: '🤖' }
}
