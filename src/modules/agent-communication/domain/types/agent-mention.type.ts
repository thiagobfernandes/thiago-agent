export type AgentMentionType = {
  targetAgentId: string
  text: string
  channelId: string
  threadTs: string
  userId: string
  eventId?: string
  owner?: boolean
  replyChannel?: 'slack' | 'whatsapp' | 'both'
}
