import { setTimeout as sleep } from 'node:timers/promises'
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { parseAgentMention } from '../../application/services/agent-mention.parser.js'
import { AgentMentionSubscriptionService } from '../../application/services/agent-mention-subscription.service.js'
import { findSlackEventRejection, SlackMessageEventType } from '../../application/services/slack-event.validator.js'
import { AgentChannelPort } from '../../domain/ports/agent-channel.port.js'
import { extractAuthorizedSlackUserIds, SlackEnvironmentSchema } from './slack-environment.schema.js'
import { SlackWebApiClient } from './slack-web-api.client.js'

const RECONNECT_DELAY_MS = 5_000
const PROCESSED_EVENTS_LIMIT = 500
const APP_MENTION_EVENT = 'app_mention'
const MESSAGE_EVENT = 'message'

type SocketEnvelopeType = {
  type: string
  envelope_id?: string
  payload?: { team_id?: string; event?: SlackMessageEventType }
}

// Socket Mode: o Slack abre o WebSocket de fora para dentro, sem endpoint público na máquina.
@Injectable()
export class SlackSocketModeClient implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(SlackSocketModeClient.name)
  private readonly environment = createEnvironment(SlackEnvironmentSchema)
  private readonly processedEventKeys = new Set<string>()
  private socket?: WebSocket
  private botUserId?: string
  private stopped = false

  constructor(
    private readonly slackWebApiClient: SlackWebApiClient,
    private readonly agentChannel: AgentChannelPort,
    private readonly agentMentionSubscription: AgentMentionSubscriptionService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.isConfigured()) return
    void this.connect()
  }

  onApplicationShutdown(): void {
    this.stopped = true
    this.socket?.close()
  }

  private isConfigured(): boolean {
    return this.agentChannel.isEnabled() && this.environment.SLACK_SOCKET_MODE_ENABLED && Boolean(this.environment.SLACK_APP_TOKEN)
  }

  private async connect(): Promise<void> {
    try {
      this.botUserId ??= (await this.agentChannel.identify()).botUserId
      const slackResponse = await this.slackWebApiClient.call('apps.connections.open', {}, this.environment.SLACK_APP_TOKEN)
      this.openSocket(String(slackResponse.url))
    } catch (error) {
      this.logger.error({ event: LogEventEnum.SLACK_SOCKET_CLOSED, error })
      await this.reconnectLater()
    }
  }

  private openSocket(socketUrl: string): void {
    const socket = new WebSocket(socketUrl)
    socket.addEventListener('message', (messageEvent) => void this.handleRawMessage(socket, String(messageEvent.data)))
    socket.addEventListener('close', () => void this.reconnectLater())
    this.socket = socket
  }

  // Desconexões são normais (o Slack renova a conexão de tempos em tempos): sempre abre uma nova URL.
  private async reconnectLater(): Promise<void> {
    if (this.stopped) return
    this.logger.warn({ event: LogEventEnum.SLACK_SOCKET_CLOSED, message: 'slack socket closed; reconnecting' })
    await sleep(RECONNECT_DELAY_MS)
    if (!this.stopped) await this.connect()
  }

  private async handleRawMessage(socket: WebSocket, rawMessage: string): Promise<void> {
    const socketEnvelope = JSON.parse(rawMessage) as SocketEnvelopeType
    if (socketEnvelope.type === 'hello') this.logger.log({ event: LogEventEnum.SLACK_SOCKET_CONNECTED, message: 'slack socket mode connected' })
    if (socketEnvelope.type === 'disconnect') socket.close()
    if (!socketEnvelope.envelope_id) return
    // O ack vem antes do processamento: sem ele o Slack reenvia o evento.
    socket.send(JSON.stringify({ envelope_id: socketEnvelope.envelope_id }))
    if (socketEnvelope.type === 'events_api') await this.handleEventSafely(socketEnvelope)
  }

  private async handleEventSafely(socketEnvelope: SocketEnvelopeType): Promise<void> {
    try {
      await this.handleEvent(socketEnvelope.payload?.team_id, socketEnvelope.payload?.event)
    } catch (error) {
      this.logger.error({ event: LogEventEnum.SLACK_EVENT_FAILED, error })
    }
  }

  private async handleEvent(teamId: string | undefined, slackEvent: SlackMessageEventType | undefined): Promise<void> {
    if (!slackEvent || (slackEvent.type !== APP_MENTION_EVENT && slackEvent.type !== MESSAGE_EVENT)) return
    const rejection = findSlackEventRejection(teamId, slackEvent, {
      expectedWorkspaceId: this.environment.SLACK_WORKSPACE_ID || undefined,
      authorizedUserIds: extractAuthorizedSlackUserIds(this.environment),
      botUserId: this.botUserId,
    })
    if (rejection) return this.logRejection(slackEvent, rejection)
    await this.answerMention(slackEvent)
  }

  private logRejection(slackEvent: SlackMessageEventType, rejection: string): void {
    // Mensagens comuns do canal e do próprio bot não são ataque: só registra o que vem de usuário humano.
    if (slackEvent.bot_id || slackEvent.subtype) return
    this.logger.warn({ event: LogEventEnum.SLACK_EVENT_REJECTED, reason: rejection })
  }

  // app_mention e message chegam para a mesma mensagem: a segunda é ignorada.
  private markProcessed(eventKey: string): boolean {
    if (this.processedEventKeys.has(eventKey)) return false
    this.processedEventKeys.add(eventKey)
    if (this.processedEventKeys.size > PROCESSED_EVENTS_LIMIT) this.processedEventKeys.delete(this.processedEventKeys.values().next().value as string)
    return true
  }

  private async answerMention(slackEvent: SlackMessageEventType): Promise<void> {
    const parsedAgentMention = parseAgentMention(slackEvent.text as string, slackEvent.type === MESSAGE_EVENT)
    if (!parsedAgentMention || !this.markProcessed(`${slackEvent.channel}:${slackEvent.ts}`)) return
    const threadTs = slackEvent.thread_ts ?? (slackEvent.ts as string)
    const reply = await this.agentMentionSubscription.handle({
      ...parsedAgentMention,
      channelId: slackEvent.channel as string,
      threadTs,
      userId: slackEvent.user as string,
      eventId: slackEvent.ts,
      owner: slackEvent.user === this.environment.SLACK_OWNER_USER_ID,
      replyChannel: this.environment.SLACK_REPLY_CHANNEL,
    })
    if (reply) await this.agentChannel.postMessage({ channel: slackEvent.channel as string, text: reply, threadTs })
  }
}
