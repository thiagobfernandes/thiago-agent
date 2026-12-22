import type { MemoryAccountEnum } from '../enums/memory-account.enum.js'
import type { ConversationSummaryMarkerType, ConversationSummaryType } from '../types/conversation-summary.type.js'

export abstract class ConversationSummaryRepositoryPort {
  // Até onde a conversa já foi resumida (qualquer escopo).
  abstract findMarker(conversationId: string): Promise<ConversationSummaryMarkerType | undefined>
  abstract findLatest(conversationId: string, account: MemoryAccountEnum, scope: string): Promise<ConversationSummaryType | undefined>
  // Idempotente por conversa, escopo e última mensagem: devolve só os que entraram agora.
  abstract saveBatch(conversationSummaries: ConversationSummaryType[]): Promise<ConversationSummaryType[]>
  // Apaga o texto dos resumos do escopo citados por id ou que cobrem um dos momentos. A linha fica como marca de
  // processamento, para o mesmo intervalo não ser resumido de novo.
  abstract clear(ownerId: string, account: MemoryAccountEnum, scope: string, target: SummaryClearTargetType): Promise<number>
}

export type SummaryClearTargetType = { ids: string[]; moments: Date[] }
