import { AgentChannelIdentityType, AgentChannelInfoType, AgentChannelPostResultType, AgentChannelPostType } from '../types/agent-channel.type.js'

// Canal externo onde as conversas ficam visíveis (Slack hoje; Discord ou uma tela própria depois).
export abstract class AgentChannelPort {
  abstract isEnabled(): boolean
  abstract identify(): Promise<AgentChannelIdentityType>
  abstract postMessage(agentChannelPost: AgentChannelPostType): Promise<AgentChannelPostResultType>
  abstract listChannels(): Promise<AgentChannelInfoType[]>
  abstract createChannel(name: string, isPrivate: boolean): Promise<AgentChannelInfoType>
  abstract joinChannel(channelId: string): Promise<void>
}
