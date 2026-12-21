export type AgentChannelInfoType = { id: string; name: string; isPrivate: boolean; isMember: boolean }

export type AgentChannelPostType = { channel: string; text: string; threadTs?: string }

export type AgentChannelPostResultType = { channelId: string; ts: string }

export type AgentChannelIdentityType = { workspaceId: string; botUserId: string; workspaceName?: string }
