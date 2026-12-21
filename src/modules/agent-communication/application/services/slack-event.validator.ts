export type SlackMessageEventType = {
  type: string
  user?: string
  text?: string
  channel?: string
  ts?: string
  thread_ts?: string
  bot_id?: string
  subtype?: string
}

export type SlackEventAccessType = {
  expectedWorkspaceId?: string
  authorizedUserIds: readonly string[]
  botUserId?: string
}

export enum SlackEventRejectionEnum {
  WRONG_WORKSPACE = 'wrong_workspace',
  BOT_OR_SYSTEM_MESSAGE = 'bot_or_system_message',
  OWN_MESSAGE = 'own_message',
  UNAUTHORIZED_USER = 'unauthorized_user',
  INCOMPLETE_EVENT = 'incomplete_event',
}

// Mensagem de bot (inclusive do próprio NOUS) nunca inicia processamento: evita loop e automação externa.
export function findSlackEventRejection(teamId: string | undefined, slackEvent: SlackMessageEventType, slackEventAccess: SlackEventAccessType): SlackEventRejectionEnum | undefined {
  if (slackEventAccess.expectedWorkspaceId && teamId !== slackEventAccess.expectedWorkspaceId) return SlackEventRejectionEnum.WRONG_WORKSPACE
  if (slackEvent.bot_id || slackEvent.subtype) return SlackEventRejectionEnum.BOT_OR_SYSTEM_MESSAGE
  if (!slackEvent.user || !slackEvent.channel || !slackEvent.ts || !slackEvent.text) return SlackEventRejectionEnum.INCOMPLETE_EVENT
  if (slackEvent.user === slackEventAccess.botUserId) return SlackEventRejectionEnum.OWN_MESSAGE
  if (!slackEventAccess.authorizedUserIds.includes(slackEvent.user)) return SlackEventRejectionEnum.UNAUTHORIZED_USER
  return undefined
}
