const AGENT_ALIASES: Readonly<Record<string, string>> = {
  atlas: 'project_manager',
  supervisor: 'supervisor',
  developer: 'developer',
  reviewer: 'reviewer',
  documentation: 'documentation',
  finalizer: 'finalizer',
  james: 'conversational',
}

const USER_MENTION_PATTERN = /<@[A-Z0-9]+>/g
const AGENT_PREFIX_PATTERN = /^@?([a-zà-ú]+)[\s,:]+/i

export type ParsedAgentMentionType = { targetAgentId: string; text: string }

// "<@UBOT> @Atlas como está o Contexty?" → Atlas + pergunta. Sem nome de agente, quem responde é o Atlas.
export function parseAgentMention(rawText: string, requireAgentName: boolean): ParsedAgentMentionType | undefined {
  const text = rawText.replace(USER_MENTION_PATTERN, ' ').trim()
  if (/^@?(?:atlas|supervisor|developer|reviewer|documentation|finalizer|james)$/i.test(text)) return undefined
  const agentPrefixMatch = AGENT_PREFIX_PATTERN.exec(text)
  const targetAgentId = agentPrefixMatch ? AGENT_ALIASES[agentPrefixMatch[1].toLowerCase()] : undefined
  if (!targetAgentId) return requireAgentName || !text ? undefined : { targetAgentId: 'project_manager', text }
  const question = text.slice(agentPrefixMatch?.[0].length).trim()
  if (!question) return undefined
  return { targetAgentId, text: question }
}
