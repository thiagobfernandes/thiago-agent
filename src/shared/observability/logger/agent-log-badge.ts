import type { styleText } from 'node:util'

type AgentLogBadgeType = { label: string; style: Parameters<typeof styleText>[0] }

// Quem está falando na linha de log. O emoji e as maiúsculas destacam também sem cor (arquivo do pm2).
const AGENT_LOG_BADGES: Readonly<Record<string, AgentLogBadgeType>> = {
  conversational: { label: '🤵 JAMES', style: ['bold', 'black', 'bgCyan'] },
  project_manager: { label: '🧑‍💼 ATLAS', style: ['bold', 'white', 'bgBlue'] },
  supervisor: { label: '🧠 SUPERVISOR', style: ['bold', 'white', 'bgMagenta'] },
  developer: { label: '💻 DEVELOPER', style: ['bold', 'black', 'bgGreen'] },
  reviewer: { label: '🔍 REVIEWER', style: ['bold', 'black', 'bgYellow'] },
  documentation: { label: '📝 DOCUMENTATION', style: ['bold', 'black', 'bgWhite'] },
  finalizer: { label: '📦 FINALIZER', style: ['bold', 'black', 'bgWhite'] },
  machine_operator: { label: '🖥️ HERMES', style: ['bold', 'black', 'bgCyanBright'] },
  argos: { label: '👁️ ARGOS', style: ['bold', 'white', 'bgRed'] },
}

export function findAgentLogBadge(agentRole: unknown): AgentLogBadgeType | undefined {
  if (typeof agentRole !== 'string' || !agentRole) return undefined
  return AGENT_LOG_BADGES[agentRole] ?? { label: `🤖 ${agentRole.toUpperCase()}`, style: ['bold', 'inverse'] }
}
