import type { MemoryAccountEnum } from '../enums/memory-account.enum.js'
import type { ConversationSummaryMarkerType, ConversationSummaryType } from '../types/conversation-summary.type.js'

export abstract class ConversationSummaryRepositoryPort {
  // Até onde a conversa já foi resumida (qualquer escopo).
  abstract findMarker(conversationId: string): Promise<ConversationSummaryMarkerType | undefined>
  abstract findLatest(conversationId: string, account: MemoryAccountEnum, scope: string): Promise<ConversationSummaryType | undefined>
  // Idempotente por conversa, escopo e última mensagem: devolve só os que entraram agora.
  abstract saveBatch(conversationSummaries: ConversationSummaryType[]): Promise<ConversationSummaryType[]>
}
