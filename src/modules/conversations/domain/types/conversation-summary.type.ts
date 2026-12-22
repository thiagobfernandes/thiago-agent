import type { MemoryAccountEnum } from '../enums/memory-account.enum.js'

// Resumo de um intervalo de mensagens que saiu da janela do histórico, separado por conta e escopo.
// Resumo vazio é só a marca de processamento de um intervalo sem nada visível.
export type ConversationSummaryType = {
  id: string
  conversationId: string
  ownerId: string
  account: MemoryAccountEnum
  scope: string
  fromMessageId: string
  toMessageId: string
  fromMessageAt: Date
  toMessageAt: Date
  messageCount: number
  summary: string
  processedAt: Date
}

export type ConversationSummaryMarkerType = { toMessageId: string; toMessageAt: Date }
