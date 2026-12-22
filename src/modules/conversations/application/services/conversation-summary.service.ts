import { randomUUID } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { ConversationSummarizerAgent, type ConversationSummarizerOutputType } from '../../../agents/index.js'
import type { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'
import { MemoryFactKindEnum } from '../../domain/enums/memory-fact-kind.enum.js'
import { MemoryTombstoneKindEnum } from '../../domain/enums/memory-tombstone-kind.enum.js'
import { MemoryTombstoneRepositoryPort } from '../../domain/ports/memory-tombstone.repository.port.js'
import { ConversationSummaryRepositoryPort } from '../../domain/ports/conversation-summary.repository.port.js'
import type { ConversationSummaryType } from '../../domain/types/conversation-summary.type.js'
import { ConversationHistoryService, MAX_HISTORY_MESSAGES } from './conversation-history.service.js'
import { buildMemoryScope, type MemoryScopeType } from './memory-scope.builder.js'
import { ProjectMemoryService, type MemoryFactCandidateType } from './project-memory.service.js'

// Uma chamada de modelo a cada lote de mensagens que saiu da janela, nunca uma por mensagem.
export const SUMMARY_TRIGGER_MESSAGES = 10
export const SUMMARY_BATCH_MAX_MESSAGES = 60
const MAX_SUMMARY_LENGTH = 2000

export type ResolvedMemoryScopeType = { memoryScope: MemoryScopeType; isVisible: (text: string, contextProject?: string) => boolean }
// undefined = o projeto da marca não existe mais ou não é visível: o trecho dele não é resumido.
export type MemoryScopeResolverType = (contextProject?: string) => Promise<ResolvedMemoryScopeType | undefined>
export type SummaryRequestType = { conversationId: string; ownerId: string; resolveScope: MemoryScopeResolverType }

type SummaryDraftType = { memoryScope: MemoryScopeType; messages: ConversationMessageEntity[]; output: ConversationSummarizerOutputType }

@Injectable()
export class ConversationSummaryService {
  private readonly logger = new Logger(ConversationSummaryService.name)
  private running?: Promise<void>

  constructor(
    private readonly conversationHistory: ConversationHistoryService,
    private readonly conversationSummarizerAgent: ConversationSummarizerAgent,
    private readonly conversationSummaryRepository: ConversationSummaryRepositoryPort,
    private readonly projectMemory: ProjectMemoryService,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly memoryTombstoneRepository: MemoryTombstoneRepositoryPort,
  ) {}

  // Depois da resposta, fora do caminho dela. Um lote por vez no processo; entre processos, o índice único resolve.
  schedule(summaryRequest: SummaryRequestType): void {
    if (!this.projectMemory.enabled || this.running) return
    this.running = this.summarizeIfDue(summaryRequest)
      .then(() => undefined)
      .catch((error: unknown) => this.logger.warn({ event: LogEventEnum.MEMORY_SUMMARY_FAILED, error }))
      .finally(() => {
        this.running = undefined
      })
  }

  async whenIdle(): Promise<void> {
    await this.running
  }

  async summarizeIfDue(summaryRequest: SummaryRequestType): Promise<number> {
    const marker = await this.conversationSummaryRepository.findMarker(summaryRequest.conversationId)
    const pendingMessages = await this.conversationHistory.findMessagesAfter(
      summaryRequest.conversationId,
      marker,
      MAX_HISTORY_MESSAGES + SUMMARY_BATCH_MAX_MESSAGES,
    )
    const outOfWindowCount = pendingMessages.length - MAX_HISTORY_MESSAGES
    if (outOfWindowCount < SUMMARY_TRIGGER_MESSAGES) return 0
    const batch = pendingMessages.slice(0, Math.min(outOfWindowCount, SUMMARY_BATCH_MAX_MESSAGES))
    const summarizableMessages = await this.excludeHiddenMessages(summaryRequest.ownerId, batch)
    const summaryDrafts = await this.buildDrafts(summarizableMessages, summaryRequest.resolveScope)
    return this.saveDrafts(summaryRequest, batch, summaryDrafts)
  }

  // Mensagem esquecida e conversa sobre a memória não entram em resumo; o lote ainda avança a marca por inteiro.
  private async excludeHiddenMessages(ownerId: string, batch: ConversationMessageEntity[]): Promise<ConversationMessageEntity[]> {
    const hiddenIds = new Set(
      await this.memoryTombstoneRepository.findFingerprints(
        ownerId,
        MemoryTombstoneKindEnum.MESSAGE,
        batch.map((message) => message.id),
      ),
    )
    return batch.filter((message) => !hiddenIds.has(message.id))
  }

  // Trecho de cada conta/projeto resumido separado, na conta dele: o pessoal nunca vê mensagem de trabalho e vice-versa.
  private async buildDrafts(batch: ConversationMessageEntity[], resolveScope: MemoryScopeResolverType): Promise<SummaryDraftType[]> {
    const summaryDrafts: SummaryDraftType[] = []
    for (const [contextProject, groupMessages] of groupByContextProject(batch)) {
      const resolvedMemoryScope = await resolveScope(contextProject)
      const visibleMessages = groupMessages.filter((message) => resolvedMemoryScope?.isVisible(message.text, message.contextProject))
      if (!resolvedMemoryScope || !visibleMessages.length) continue
      const output = await this.summarize(resolvedMemoryScope.memoryScope, visibleMessages)
      summaryDrafts.push({ memoryScope: resolvedMemoryScope.memoryScope, messages: visibleMessages, output })
    }
    return summaryDrafts
  }

  private async summarize(memoryScope: MemoryScopeType, messages: ConversationMessageEntity[]): Promise<ConversationSummarizerOutputType> {
    const summarizerInput = {
      turns: messages.map((message) => ({ fromRequester: message.isFromRequester(), text: message.text })),
      projectName: memoryScope.project?.name,
    }
    const execute = async () => (await this.conversationSummarizerAgent.execute(summarizerInput)).output
    const project = memoryScope.project
    return project ? CorrelationContext.run({ contextProject: { slug: project.slug, professional: project.professional } }, execute) : execute()
  }

  // Só quem gravou o resumo registra os fatos dele: reprocessar o mesmo intervalo não duplica nada.
  private async saveDrafts(summaryRequest: SummaryRequestType, batch: ConversationMessageEntity[], summaryDrafts: SummaryDraftType[]): Promise<number> {
    const lastMessage = batch.at(-1)!
    const conversationSummaries = summaryDrafts.length
      ? summaryDrafts.map((summaryDraft) =>
          buildSummary(summaryRequest.conversationId, summaryDraft.memoryScope, summaryDraft.messages, lastMessage, summaryDraft.output.summary),
        )
      : [buildSummary(summaryRequest.conversationId, buildMemoryScope(summaryRequest.ownerId), batch, lastMessage, '')]
    const insertedSummaries = await this.unitOfWork.run(async () => {
      const inserted = await this.conversationSummaryRepository.saveBatch(conversationSummaries)
      for (const conversationSummary of inserted) await this.recordSummaryFacts(conversationSummary, conversationSummaries, summaryDrafts)
      return inserted
    })
    this.logger.log({ event: LogEventEnum.MEMORY_SUMMARY_RECORDED, count: insertedSummaries.length, messageCount: batch.length })
    return insertedSummaries.length
  }

  private async recordSummaryFacts(
    conversationSummary: ConversationSummaryType,
    conversationSummaries: ConversationSummaryType[],
    summaryDrafts: SummaryDraftType[],
  ): Promise<void> {
    const summaryDraft = summaryDrafts[conversationSummaries.indexOf(conversationSummary)]
    if (!summaryDraft) return
    await this.projectMemory.recordFactsFromSummary(summaryDraft.memoryScope, mapFactCandidates(summaryDraft.output), 'summary:' + conversationSummary.id)
  }
}

function groupByContextProject(messages: ConversationMessageEntity[]): Map<string | undefined, ConversationMessageEntity[]> {
  const groups = new Map<string | undefined, ConversationMessageEntity[]>()
  for (const message of messages) groups.set(message.contextProject, [...(groups.get(message.contextProject) ?? []), message])
  return groups
}

// `toMessageId` é o fim do lote processado (a marca); `fromMessageId` é a primeira mensagem do trecho deste escopo.
function buildSummary(
  conversationId: string,
  memoryScope: MemoryScopeType,
  messages: ConversationMessageEntity[],
  lastMessage: ConversationMessageEntity,
  summary: string,
): ConversationSummaryType {
  return {
    id: randomUUID(),
    conversationId,
    ownerId: memoryScope.ownerId,
    account: memoryScope.account,
    scope: memoryScope.scope,
    fromMessageId: messages[0].id,
    toMessageId: lastMessage.id,
    fromMessageAt: messages[0].createdAt,
    toMessageAt: lastMessage.createdAt,
    messageCount: messages.length,
    summary: redactSecretText(summary.trim()).slice(0, MAX_SUMMARY_LENGTH),
    processedAt: new Date(),
  }
}

// O que o dono não confirmou fica como hipótese, mesmo que o modelo tenha chamado de decisão.
function mapFactCandidates(output: ConversationSummarizerOutputType): MemoryFactCandidateType[] {
  return output.facts.map((fact) => ({
    subject: fact.subject,
    statement: fact.statement,
    kind: fact.confirmedByOwner ? (fact.kind as MemoryFactKindEnum) : MemoryFactKindEnum.HYPOTHESIS,
  }))
}
