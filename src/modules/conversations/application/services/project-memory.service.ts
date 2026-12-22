import { Injectable, Logger } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { MemoryFactKindEnum } from '../../domain/enums/memory-fact-kind.enum.js'
import { ConversationSummaryRepositoryPort } from '../../domain/ports/conversation-summary.repository.port.js'
import { MemoryFactRepositoryPort } from '../../domain/ports/memory-fact.repository.port.js'
import type { ConversationSummaryType } from '../../domain/types/conversation-summary.type.js'
import type { MemoryFactRecordResultEnum, MemoryFactType } from '../../domain/types/memory-fact.type.js'
import { ConversationMemoryEnvironmentSchema } from '../../infrastructure/conversation-memory-environment.schema.js'
import { MemoryTombstoneKindEnum } from '../../domain/enums/memory-tombstone-kind.enum.js'
import { MemoryTombstoneRepositoryPort } from '../../domain/ports/memory-tombstone.repository.port.js'
import { buildFactFingerprint } from './memory-fingerprint.js'
import type { MemoryScopeType } from './memory-scope.builder.js'
import { findUnsafeMemoryText } from './memory-text.policy.js'

export type MemoryFactCandidateType = { subject: string; statement: string; kind: MemoryFactKindEnum }

export enum MemoryFactRejectionEnum {
  REJECTED = 'rejected',
  DISABLED = 'disabled',
  UNAVAILABLE = 'unavailable',
}

const MAX_SUBJECT_LENGTH = 80
const MAX_STATEMENT_LENGTH = 300
const MAX_CONTEXT_FACTS = 8
export const FACT_KIND_LABELS: Record<MemoryFactKindEnum, string> = {
  [MemoryFactKindEnum.DECISION]: 'Decisão',
  [MemoryFactKindEnum.FACT]: 'Fato',
  [MemoryFactKindEnum.HYPOTHESIS]: 'Hipótese',
}
export const DAY_MONTH_FORMAT = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' })

@Injectable()
export class ProjectMemoryService {
  private readonly logger = new Logger(ProjectMemoryService.name)
  private readonly environment = createEnvironment(ConversationMemoryEnvironmentSchema)

  constructor(
    private readonly memoryFactRepository: MemoryFactRepositoryPort,
    private readonly conversationSummaryRepository: ConversationSummaryRepositoryPort,
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly memoryTombstoneRepository: MemoryTombstoneRepositoryPort,
  ) {}

  get enabled(): boolean {
    return this.environment.CONVERSATION_MEMORY_ENABLED
  }

  // Decisão dita pelo dono na mensagem atual. Falha da memória não derruba a resposta.
  async recordFact(
    memoryScope: MemoryScopeType,
    memoryFactCandidate: MemoryFactCandidateType,
    source: string,
  ): Promise<MemoryFactRecordResultEnum | MemoryFactRejectionEnum> {
    if (!this.enabled) return MemoryFactRejectionEnum.DISABLED
    if (!this.isAcceptable(memoryFactCandidate)) return MemoryFactRejectionEnum.REJECTED
    try {
      return await this.unitOfWork.run(() => this.storeFact(memoryScope, memoryFactCandidate, source))
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.MEMORY_UNAVAILABLE, error })
      return MemoryFactRejectionEnum.UNAVAILABLE
    }
  }

  // Dentro da transação do resumo: erro de banco sobe e desfaz o resumo junto, para o intervalo ser reprocessado.
  // Fato esquecido pelo dono (lápide) não volta pelo resumo, mesmo que o resumidor o encontre de novo.
  async recordFactsFromSummary(memoryScope: MemoryScopeType, memoryFactCandidates: MemoryFactCandidateType[], source: string): Promise<void> {
    const acceptableCandidates = memoryFactCandidates.filter((candidate) => this.isAcceptable(candidate))
    const forgottenFingerprints = new Set(
      await this.memoryTombstoneRepository.findFingerprints(
        memoryScope.ownerId,
        MemoryTombstoneKindEnum.FACT,
        acceptableCandidates.map((candidate) => buildCandidateFingerprint(memoryScope, candidate)),
      ),
    )
    for (const memoryFactCandidate of acceptableCandidates.filter((candidate) => !forgottenFingerprints.has(buildCandidateFingerprint(memoryScope, candidate))))
      await this.storeFact(memoryScope, memoryFactCandidate, source)
  }

  // Ordem de relevância depois do estado confirmado: decisões e fatos vigentes, depois o resumo mais recente.
  async buildContext(memoryScope: MemoryScopeType, conversationId: string): Promise<string | undefined> {
    if (!this.enabled) return undefined
    try {
      const memoryFacts = await this.memoryFactRepository.findActive(memoryScope.ownerId, memoryScope.account, memoryScope.scope, new Date(), MAX_CONTEXT_FACTS)
      const conversationSummary = await this.conversationSummaryRepository.findLatest(conversationId, memoryScope.account, memoryScope.scope)
      return this.fitBudget([...buildFactLines(memoryFacts), ...(conversationSummary ? [buildSummaryBlock(conversationSummary)] : [])])
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.MEMORY_UNAVAILABLE, error })
      return undefined
    }
  }

  private isAcceptable(memoryFactCandidate: MemoryFactCandidateType): boolean {
    const rejection =
      findUnsafeMemoryText(memoryFactCandidate.subject, MAX_SUBJECT_LENGTH) ?? findUnsafeMemoryText(memoryFactCandidate.statement, MAX_STATEMENT_LENGTH)
    if (rejection) this.logger.warn({ event: LogEventEnum.MEMORY_FACT_REJECTED, reason: rejection })
    return !rejection
  }

  private async storeFact(memoryScope: MemoryScopeType, memoryFactCandidate: MemoryFactCandidateType, source: string): Promise<MemoryFactRecordResultEnum> {
    const memoryFactRecordResult = await this.memoryFactRepository.record({
      ownerId: memoryScope.ownerId,
      account: memoryScope.account,
      scope: memoryScope.scope,
      subject: normalizeSubject(memoryFactCandidate.subject),
      statement: memoryFactCandidate.statement.trim(),
      kind: memoryFactCandidate.kind,
      source,
      recordedAt: new Date(),
    })
    this.logger.log({ event: LogEventEnum.MEMORY_FACT_RECORDED, status: memoryFactRecordResult, kind: memoryFactCandidate.kind })
    return memoryFactRecordResult
  }

  // Corta pelas menos relevantes (o fim da lista); conta o que ficou de fora sem expor o valor.
  private fitBudget(contextBlocks: string[]): string | undefined {
    const keptBlocks: string[] = []
    let usedChars = 0
    for (const contextBlock of contextBlocks) {
      if (usedChars + contextBlock.length + 1 > this.environment.CONVERSATION_MEMORY_CONTEXT_CHARS) break
      keptBlocks.push(contextBlock)
      usedChars += contextBlock.length + 1
    }
    const omittedCount = contextBlocks.length - keptBlocks.length
    if (omittedCount) this.logger.warn({ event: LogEventEnum.MEMORY_CONTEXT_TRUNCATED, omittedCount })
    return keptBlocks.length ? keptBlocks.join('\n') : undefined
  }
}

// Hipótese fica guardada para consulta, mas não orienta resposta nem plano.
function buildFactLines(memoryFacts: MemoryFactType[]): string[] {
  return memoryFacts
    .filter((memoryFact) => memoryFact.kind !== MemoryFactKindEnum.HYPOTHESIS)
    .map(
      (memoryFact) =>
        `- ${FACT_KIND_LABELS[memoryFact.kind]} (${DAY_MONTH_FORMAT.format(memoryFact.recordedAt)}) ${memoryFact.subject}: ${memoryFact.statement}`,
    )
}

function buildSummaryBlock(conversationSummary: ConversationSummaryType): string {
  const period = `${DAY_MONTH_FORMAT.format(conversationSummary.fromMessageAt)} a ${DAY_MONTH_FORMAT.format(conversationSummary.toMessageAt)}`
  return `Resumo da conversa de ${period} (não serve para status):\n${conversationSummary.summary}`
}

function buildCandidateFingerprint(memoryScope: MemoryScopeType, memoryFactCandidate: MemoryFactCandidateType): string {
  return buildFactFingerprint(memoryScope.account, memoryScope.scope, normalizeSubject(memoryFactCandidate.subject), memoryFactCandidate.statement)
}

export function normalizeSubject(subject: string): string {
  return subject.trim().toLowerCase().replace(/\s+/g, ' ')
}
