import type { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { ConversationSummaryRepositoryPort, type SummaryClearTargetType } from '../../domain/ports/conversation-summary.repository.port.js'
import type { ConversationSummaryMarkerType, ConversationSummaryType } from '../../domain/types/conversation-summary.type.js'

// Mesma semântica do adapter TypeORM, para testes sem banco.
export class ConversationSummaryInMemoryRepository extends ConversationSummaryRepositoryPort {
  readonly summaries: ConversationSummaryType[] = []
  unavailable = false

  async findMarker(conversationId: string): Promise<ConversationSummaryMarkerType | undefined> {
    this.validateAvailable()
    const [latest] = this.findOfConversation(conversationId)
    return latest && { toMessageId: latest.toMessageId, toMessageAt: latest.toMessageAt }
  }

  async findLatest(conversationId: string, account: MemoryAccountEnum, scope: string): Promise<ConversationSummaryType | undefined> {
    this.validateAvailable()
    return this.findOfConversation(conversationId).find(
      (conversationSummary) => conversationSummary.account === account && conversationSummary.scope === scope && conversationSummary.summary !== '',
    )
  }

  async saveBatch(conversationSummaries: ConversationSummaryType[]): Promise<ConversationSummaryType[]> {
    this.validateAvailable()
    const inserted = conversationSummaries.filter((conversationSummary) => !this.summaries.some((stored) => isSameInterval(stored, conversationSummary)))
    this.summaries.push(...inserted)
    return inserted
  }

  async clear(ownerId: string, account: MemoryAccountEnum, scope: string, { ids, moments }: SummaryClearTargetType): Promise<number> {
    this.validateAvailable()
    const cleared = this.summaries.filter(
      (conversationSummary) =>
        conversationSummary.ownerId === ownerId &&
        conversationSummary.account === account &&
        conversationSummary.scope === scope &&
        (ids.includes(conversationSummary.id) ||
          moments.some((moment) => conversationSummary.fromMessageAt <= moment && conversationSummary.toMessageAt >= moment)),
    )
    for (const conversationSummary of cleared) conversationSummary.summary = ''
    return cleared.length
  }

  // Ordem de inserção desempata o mesmo horário (mensagens no mesmo milissegundo nos testes).
  private findOfConversation(conversationId: string): ConversationSummaryType[] {
    return this.summaries
      .map((conversationSummary, index) => ({ conversationSummary, index }))
      .filter(({ conversationSummary }) => conversationSummary.conversationId === conversationId)
      .toSorted(
        (first, second) => second.conversationSummary.toMessageAt.getTime() - first.conversationSummary.toMessageAt.getTime() || second.index - first.index,
      )
      .map(({ conversationSummary }) => conversationSummary)
  }

  private validateAvailable(): void {
    if (this.unavailable) throw new Error('memória indisponível')
  }
}

function isSameInterval(stored: ConversationSummaryType, candidate: ConversationSummaryType): boolean {
  return stored.conversationId === candidate.conversationId && stored.scope === candidate.scope && stored.toMessageId === candidate.toMessageId
}
