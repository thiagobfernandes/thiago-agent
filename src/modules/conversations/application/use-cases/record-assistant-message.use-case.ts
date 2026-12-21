import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ConversationMessageRoleEnum } from '../../domain/enums/conversation-message-role.enum.js'
import { RecordAssistantMessageDTO } from '../dtos/record-assistant-message.dto.js'
import { ConversationHistoryService } from '../services/conversation-history.service.js'

@Injectable()
export class RecordAssistantMessageUseCase implements UseCasePort<RecordAssistantMessageDTO, void> {
  constructor(private readonly conversationHistory: ConversationHistoryService) {}

  // Sem conversa aberta (ex: task criada direto pela API) não há histórico para registrar.
  async execute(recordAssistantMessageDTO: RecordAssistantMessageDTO): Promise<void> {
    const conversationEntity = await this.conversationHistory.findConversation(recordAssistantMessageDTO.channel, recordAssistantMessageDTO.requesterId)
    if (!conversationEntity) return
    await this.conversationHistory.appendMessage({
      conversationId: conversationEntity.id,
      role: ConversationMessageRoleEnum.ASSISTANT,
      text: recordAssistantMessageDTO.text,
      taskId: recordAssistantMessageDTO.taskId,
    })
  }
}
