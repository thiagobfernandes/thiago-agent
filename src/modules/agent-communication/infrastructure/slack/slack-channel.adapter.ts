import { Injectable } from '@nestjs/common'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { AgentChannelPort } from '../../domain/ports/agent-channel.port.js'
import { AgentChannelIdentityType, AgentChannelInfoType, AgentChannelPostResultType, AgentChannelPostType } from '../../domain/types/agent-channel.type.js'
import { SlackEnvironmentSchema } from './slack-environment.schema.js'
import { SlackWebApiClient } from './slack-web-api.client.js'

const CHANNEL_PAGE_SIZE = 200

type SlackChannelPayloadType = { id: string; name: string; is_private?: boolean; is_member?: boolean }

@Injectable()
export class SlackChannelAdapter extends AgentChannelPort {
  private readonly environment = createEnvironment(SlackEnvironmentSchema)

  constructor(private readonly slackWebApiClient: SlackWebApiClient) {
    super()
  }

  isEnabled(): boolean {
    return this.environment.SLACK_ENABLED && Boolean(this.environment.SLACK_BOT_TOKEN)
  }

  async identify(): Promise<AgentChannelIdentityType> {
    const slackResponse = await this.slackWebApiClient.call('auth.test')
    if (this.environment.SLACK_WORKSPACE_ID && slackResponse.team_id !== this.environment.SLACK_WORKSPACE_ID) throw new Error('Workspace Slack divergente')
    return {
      workspaceId: String(slackResponse.team_id),
      botUserId: String(slackResponse.user_id),
      workspaceName: typeof slackResponse.team === 'string' ? slackResponse.team : '',
    }
  }

  async postMessage(agentChannelPost: AgentChannelPostType): Promise<AgentChannelPostResultType> {
    await this.identify()
    const slackResponse = await this.slackWebApiClient.call('chat.postMessage', {
      channel: agentChannelPost.channel,
      text: agentChannelPost.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
      thread_ts: agentChannelPost.threadTs,
      unfurl_links: false,
      unfurl_media: false,
    })
    if (typeof slackResponse.channel !== 'string' || typeof slackResponse.ts !== 'string') throw new Error('Resposta inválida do Slack')
    return { channelId: slackResponse.channel, ts: slackResponse.ts }
  }

  async listChannels(): Promise<AgentChannelInfoType[]> {
    const agentChannelInfos: AgentChannelInfoType[] = []
    let cursor: string | undefined
    do {
      const slackResponse = await this.slackWebApiClient.call('conversations.list', {
        types: 'public_channel,private_channel',
        exclude_archived: true,
        limit: CHANNEL_PAGE_SIZE,
        cursor,
      })
      agentChannelInfos.push(...((slackResponse.channels ?? []) as SlackChannelPayloadType[]).map((slackChannel) => mapChannel(slackChannel)))
      cursor = (slackResponse.response_metadata as { next_cursor?: string } | undefined)?.next_cursor || undefined
    } while (cursor)
    return agentChannelInfos
  }

  async createChannel(name: string, isPrivate: boolean): Promise<AgentChannelInfoType> {
    const slackResponse = await this.slackWebApiClient.call('conversations.create', { name, is_private: isPrivate })
    return mapChannel(slackResponse.channel as SlackChannelPayloadType)
  }

  async joinChannel(channelId: string): Promise<void> {
    await this.slackWebApiClient.call('conversations.join', { channel: channelId })
  }
}

function mapChannel(slackChannel: SlackChannelPayloadType): AgentChannelInfoType {
  return { id: slackChannel.id, name: slackChannel.name, isPrivate: Boolean(slackChannel.is_private), isMember: Boolean(slackChannel.is_member) }
}
