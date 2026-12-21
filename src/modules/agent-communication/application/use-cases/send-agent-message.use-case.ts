import { createHash } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { OutboxService } from '../../../../shared/outbox/index.js'
import { AgentMessageEntity } from '../../domain/entities/agent-message.entity.js'
import { AgentChannelProviderEnum } from '../../domain/enums/agent-channel-provider.enum.js'
import { AgentChannelPort } from '../../domain/ports/agent-channel.port.js'
import { AgentCommunicationPort } from '../../domain/ports/agent-communication.port.js'
import { AgentMessageRepositoryPort } from '../../domain/ports/agent-message.repository.port.js'
import { AgentCommunicationEnvironmentSchema } from '../../infrastructure/agent-communication-environment.schema.js'
import { SendAgentMessageDTO } from '../dtos/send-agent-message.dto.js'

export const AGENT_MESSAGE_PUBLISH_OPERATION = 'message.publish'

enum SkipReasonEnum {
  DISABLED = 'disabled',
  DUPLICATE = 'duplicate',
  MESSAGE_LIMIT = 'message_limit',
  ROUND_LIMIT = 'round_limit',
}

// Mensagens determinísticas (status, revisão, entrega): nenhuma chama modelo. Limites barram loops e conversa artificial.
@Injectable()
export class SendAgentMessageUseCase implements UseCasePort<SendAgentMessageDTO, string | undefined> {
  private readonly logger = new Logger(SendAgentMessageUseCase.name)
  private readonly environment = createEnvironment(AgentCommunicationEnvironmentSchema)

  constructor(
    private readonly agentMessageRepository: AgentMessageRepositoryPort,
    private readonly agentCommunication: AgentCommunicationPort,
    private readonly agentChannel: AgentChannelPort,
    private readonly outboxService: OutboxService,
  ) {}

  async execute(sendAgentMessageDTO: SendAgentMessageDTO): Promise<string | undefined> {
    const dedupeKey = sendAgentMessageDTO.dedupeKey ?? buildDedupeKey(sendAgentMessageDTO)
    const skipReason = await this.findSkipReason(sendAgentMessageDTO, dedupeKey)
    if (skipReason) return this.skip(sendAgentMessageDTO, skipReason)
    const agentMessageEntity = await this.agentMessageRepository.save(AgentMessageEntity.create(this.buildMessageProps(sendAgentMessageDTO, dedupeKey)))
    await this.agentCommunication.deliver(agentMessageEntity)
    await this.publishToChannel(agentMessageEntity)
    return agentMessageEntity.id
  }

  private async findSkipReason(sendAgentMessageDTO: SendAgentMessageDTO, dedupeKey: string): Promise<SkipReasonEnum | undefined> {
    if (!this.environment.AGENT_COMMUNICATION_ENABLED) return SkipReasonEnum.DISABLED
    if (await this.agentMessageRepository.existsByDedupeKey(dedupeKey)) return SkipReasonEnum.DUPLICATE
    if ((await this.agentMessageRepository.countByCorrelation(sendAgentMessageDTO.correlationId)) >= this.environment.AGENT_COMMUNICATION_MAX_MESSAGES) {
      return SkipReasonEnum.MESSAGE_LIMIT
    }
    if (await this.exceedsRoundLimit(sendAgentMessageDTO)) return SkipReasonEnum.ROUND_LIMIT
    return undefined
  }

  // Uma rodada = ida e volta entre os mesmos dois agentes.
  private async exceedsRoundLimit(sendAgentMessageDTO: SendAgentMessageDTO): Promise<boolean> {
    if (!sendAgentMessageDTO.recipientAgentId) return false
    const exchangedCount = await this.agentMessageRepository.countBetween(
      sendAgentMessageDTO.correlationId,
      sendAgentMessageDTO.senderAgentId,
      sendAgentMessageDTO.recipientAgentId,
    )
    return exchangedCount >= this.environment.AGENT_COMMUNICATION_MAX_ROUNDS * 2
  }

  private skip(sendAgentMessageDTO: SendAgentMessageDTO, skipReason: SkipReasonEnum): undefined {
    if (skipReason === SkipReasonEnum.DISABLED) return undefined
    this.logger.warn({
      event: LogEventEnum.AGENT_MESSAGE_SKIPPED,
      reason: skipReason,
      messageType: sendAgentMessageDTO.type,
      sender: sendAgentMessageDTO.senderAgentId,
    })
    return undefined
  }

  private buildMessageProps(sendAgentMessageDTO: SendAgentMessageDTO, dedupeKey: string) {
    return {
      projectId: sendAgentMessageDTO.projectId,
      projectTaskId: sendAgentMessageDTO.projectTaskId,
      taskCode: sendAgentMessageDTO.taskCode,
      executionId: sendAgentMessageDTO.executionId,
      correlationId: sendAgentMessageDTO.correlationId,
      causationId: sendAgentMessageDTO.causationId,
      senderAgentId: sendAgentMessageDTO.senderAgentId,
      recipientAgentId: sendAgentMessageDTO.recipientAgentId,
      type: sendAgentMessageDTO.type,
      content: sendAgentMessageDTO.content,
      internalContent: sendAgentMessageDTO.internalContent
        ? redactSecretText(sendAgentMessageDTO.internalContent.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)/g, '[código omitido]'))
            .trim()
            .slice(0, 1500)
        : undefined,
      requiresResponse: sendAgentMessageDTO.requiresResponse ?? false,
      dedupeKey,
      externalChannel: sendAgentMessageDTO.externalChannel,
      threadKey: sendAgentMessageDTO.threadKey,
    }
  }

  private async publishToChannel(agentMessageEntity: AgentMessageEntity): Promise<void> {
    if (!agentMessageEntity.externalChannel || !this.agentChannel.isEnabled()) return
    await this.outboxService.enqueue({
      target: AgentChannelProviderEnum.SLACK,
      operation: AGENT_MESSAGE_PUBLISH_OPERATION,
      idempotencyKey: `${AgentChannelProviderEnum.SLACK}:${AGENT_MESSAGE_PUBLISH_OPERATION}:${agentMessageEntity.id}`,
      payload: { agentMessageId: agentMessageEntity.id },
    })
  }
}

function buildDedupeKey(sendAgentMessageDTO: SendAgentMessageDTO): string {
  const dedupeSource = [
    sendAgentMessageDTO.correlationId,
    sendAgentMessageDTO.senderAgentId,
    sendAgentMessageDTO.recipientAgentId ?? '',
    sendAgentMessageDTO.type,
    sendAgentMessageDTO.content.trim(),
  ].join('|')
  return createHash('sha256').update(dedupeSource).digest('hex')
}
