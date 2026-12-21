import { OutboxHandlerRegistry, OutboxMessageEntity } from '../../../../shared/outbox/index.js'
import type { AgentConversationEntity } from '../../domain/entities/agent-conversation.entity.js'
import { AgentMessageEntity } from '../../domain/entities/agent-message.entity.js'
import { AgentMessageTypeEnum } from '../../domain/enums/agent-message-type.enum.js'
import { SlackMessageOutboxHandler } from './slack-message.outbox-handler.js'
import { SendAgentMessageUseCase } from '../use-cases/send-agent-message.use-case.js'
import { InMemoryCommunicationAdapter } from '../../infrastructure/internal/in-memory-communication.adapter.js'
import { AgentMessageOrmEntity } from '../../infrastructure/persistence/agent-message.orm-entity.js'
import { SlackEnvironmentSchema } from '../../infrastructure/slack/slack-environment.schema.js'
const mock = <T>(value: unknown) => value as T

it('checks credentials only for the selected mode', () => {
  const config = { SLACK_ENABLED: true, SLACK_WORKSPACE_ID: 'T1', SLACK_BOT_TOKEN: 'xoxb-example', SLACK_APP_TOKEN: '' }
  expect(SlackEnvironmentSchema.validate({ SLACK_ENABLED: false }).error).toBeUndefined()
  expect(SlackEnvironmentSchema.validate(config).error).toBeDefined()
  expect(SlackEnvironmentSchema.validate({ ...config, SLACK_SOCKET_MODE_ENABLED: false }).error).toBeUndefined()
})

it('reuses a persisted thread after a restart and hides secrets', async () => {
  const message = AgentMessageEntity.create({
    projectTaskId: 'task',
    senderAgentId: 'developer',
    recipientAgentId: 'supervisor',
    type: AgentMessageTypeEnum.QUESTION,
    correlationId: 'a',
    content: 'TRELLO_TOKEN=private-value',
    internalContent: 'Detalhes internos do supervisor',
    dedupeKey: '1',
    requiresResponse: true,
    externalChannel: 'C1',
    threadKey: 'task',
  })
  let thread: AgentConversationEntity | undefined
  const conversations = {
    findOneByThreadKey: async () => thread,
    save: vi.fn(async (t: AgentConversationEntity) => {
      thread = t
    }),
  }
  const channel = { isEnabled: () => true, postMessage: vi.fn(async () => ({ channelId: 'C1', ts: '123' })) }
  for (const key of ['1', '2']) {
    const registry = new OutboxHandlerRegistry()
    new SlackMessageOutboxHandler(registry, mock({ findOneById: async () => message }), mock(conversations), mock(channel)).onModuleInit()
    await registry.find('slack')!(
      OutboxMessageEntity.create({ operation: 'message.publish', target: 'slack', idempotencyKey: key, payload: { agentMessageId: message.id } }),
    )
  }
  expect(JSON.stringify(channel.postMessage.mock.calls)).not.toContain('Detalhes internos')
  expect(conversations.save).toHaveBeenCalledTimes(1)
  expect(channel.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ threadTs: '123', text: expect.not.stringContaining('private-value') }))
})

it('delivers internally once while Slack is unavailable and stops repeated exchanges', async () => {
  vi.stubEnv('AGENT_COMMUNICATION_ENABLED', 'true').stubEnv('AGENT_COMMUNICATION_MAX_ROUNDS', '1')
  try {
    const delivered = new InMemoryCommunicationAdapter()
    const outbox = { enqueue: vi.fn() }
    const saved = new Set<string>()
    const repo = {
      save: async (m: AgentMessageEntity) => {
        saved.add(m.dedupeKey)
        return m
      },
      existsByDedupeKey: async (k: string) => saved.has(k),
      countByCorrelation: async () => saved.size,
      countBetween: async () => saved.size,
    }
    const send = new SendAgentMessageUseCase(mock(repo), delivered, mock({ isEnabled: () => false }), mock(outbox))
    for (const key of ['a', 'a', 'b', 'c'])
      await send.execute({
        correlationId: 'task',
        dedupeKey: key,
        senderAgentId: 'developer',
        recipientAgentId: 'supervisor',
        type: AgentMessageTypeEnum.QUESTION,
        content: 'Qual índice?',
        internalContent: 'Decisão do time: token=private \x60\x60\x60codigoPrivado\x60\x60\x60',
        externalChannel: 'C1',
      })
    expect(delivered.deliveredMessages).toHaveLength(2)
    const stored = AgentMessageOrmEntity.fromModel(delivered.deliveredMessages[0])
    expect(stored.toModel().toProps().internalContent).toBe('Decisão do time: [redacted] [código omitido]')
    expect(stored.content).toBe('Qual índice?')
    expect(outbox.enqueue).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllEnvs()
  }
})
