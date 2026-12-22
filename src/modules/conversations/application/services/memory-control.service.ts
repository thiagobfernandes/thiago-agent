import { Injectable, Logger } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { MemoryOperationEnum, PreferenceKeyEnum } from '../../../agents/index.js'
import { MemoryFactKindEnum } from '../../domain/enums/memory-fact-kind.enum.js'
import { MemoryTombstoneKindEnum } from '../../domain/enums/memory-tombstone-kind.enum.js'
import { ConversationSummaryRepositoryPort } from '../../domain/ports/conversation-summary.repository.port.js'
import { MemoryFactRepositoryPort } from '../../domain/ports/memory-fact.repository.port.js'
import { MemoryTombstoneRepositoryPort } from '../../domain/ports/memory-tombstone.repository.port.js'
import { UserDirectiveRepositoryPort } from '../../domain/ports/user-directive.repository.port.js'
import type { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { GLOBAL_DIRECTIVE_SCOPE } from '../../domain/types/user-directive.type.js'
import { ConversationMemoryEnvironmentSchema } from '../../infrastructure/conversation-memory-environment.schema.js'
import { ConversationHistoryService } from './conversation-history.service.js'
import { buildFactFingerprint } from './memory-fingerprint.js'
import type { MemoryScopeType } from './memory-scope.builder.js'
import { findUnsafeMemoryText } from './memory-text.policy.js'
import { DAY_MONTH_FORMAT, FACT_KIND_LABELS } from './project-memory.service.js'
import { buildReadableAccounts, buildReadableScopes, DIRECTIVE_KEY_LABELS, findDirectiveRejection, type DirectiveScopeType } from './user-directive.service.js'

export type MemoryRequestType = { operation: MemoryOperationEnum; reference?: string; newValue?: string }
export type MemoryControlScopeType = { memoryScope: MemoryScopeType; directiveScope: DirectiveScopeType; requestMessageId: string }

enum MemoryItemKindEnum {
  DIRECTIVE = 'directive',
  FACT = 'fact',
}

type MemoryItemType = {
  code: string
  itemKind: MemoryItemKindEnum
  account: MemoryAccountEnum
  scope: string
  slot: string
  label: string
  value: string
  factKind?: MemoryFactKindEnum
  source: string
  recordedAt: Date
}

type ForgottenVersionType = { account: MemoryAccountEnum; scope: string; slot: string; value: string; source: string }

export const MEMORY_NOT_FOUND_REPLY = 'Não achei esse item na memória desta conversa.'
export const MEMORY_UNAVAILABLE_REPLY = 'Não consegui acessar a memória agora. Nada foi alterado.'
const MEMORY_EMPTY_REPLY = 'Não guardo nenhuma preferência nem decisão sua nesta conversa.'
const MEMORY_DISABLED_CORRECTION_REPLY =
  'A memória está desligada, então não guardo valor novo. O que já está guardado ainda pode ser apagado com “esquece #código”.'
const FORGET_SCOPE_NOTE = 'Isso apaga só da minha memória e dos resumos: as mensagens continuam no histórico da conversa, e arquivos e tarefas não mudam.'
const MAX_LISTED_FACTS = 30
const MAX_OPTIONS = 3
const CODE_LENGTH = 6
const FORGET_COMMAND = /^\s*esque[cç][ae]\s+#?([0-9a-f]{6})\s*[.!]*\s*$/i
const CODE_REFERENCE = /^#?([0-9a-f]{6})$/i

// O dono confirma a exclusão com o código, como em “aprovo CÓDIGO”: o James só propõe.
export function extractForgetCode(text: string): string | undefined {
  return FORGET_COMMAND.exec(text)?.[1]?.toLowerCase()
}

@Injectable()
export class MemoryControlService {
  private readonly logger = new Logger(MemoryControlService.name)
  private readonly environment = createEnvironment(ConversationMemoryEnvironmentSchema)

  constructor(
    private readonly userDirectiveRepository: UserDirectiveRepositoryPort,
    private readonly memoryFactRepository: MemoryFactRepositoryPort,
    private readonly conversationSummaryRepository: ConversationSummaryRepositoryPort,
    private readonly memoryTombstoneRepository: MemoryTombstoneRepositoryPort,
    private readonly conversationHistory: ConversationHistoryService,
    private readonly unitOfWork: UnitOfWorkPort,
  ) {}

  // Consultar e apagar funcionam com a memória desligada: o dono sempre pode ver e limpar o que já está guardado.
  async handle(memoryRequest: MemoryRequestType, memoryControlScope: MemoryControlScopeType): Promise<string> {
    return this.withAvailableMemory(async () => {
      const memoryItems = await this.findItems(memoryControlScope)
      switch (memoryRequest.operation) {
        case MemoryOperationEnum.LIST:
          return buildListReply(memoryItems)
        case MemoryOperationEnum.EXPLAIN:
          return buildExplainReply(findMatchingItems(memoryItems, memoryRequest.reference))
        case MemoryOperationEnum.FORGET:
          return buildForgetProposal(findMatchingItems(memoryItems, memoryRequest.reference))
        default:
          return this.correct(findMatchingItems(memoryItems, memoryRequest.reference), memoryRequest.newValue, memoryControlScope)
      }
    })
  }

  // Só itens que a rodada pode ver: código de outra conta ou de outro projeto responde igual a código inexistente.
  async forget(code: string, memoryControlScope: MemoryControlScopeType): Promise<string> {
    return this.withAvailableMemory(async () => {
      const memoryItem = (await this.findItems(memoryControlScope)).find((candidate) => candidate.code === code)
      if (!memoryItem) return MEMORY_NOT_FOUND_REPLY
      const { ownerId } = memoryControlScope.memoryScope
      await this.unitOfWork.run(async () => this.propagateForgotten(ownerId, await this.deleteItem(ownerId, memoryItem)))
      this.logger.log({ event: LogEventEnum.MEMORY_ITEM_FORGOTTEN, kind: memoryItem.itemKind })
      return `Pronto, esqueci “${memoryItem.label}”. ${FORGET_SCOPE_NOTE}`
    })
  }

  // Mensagens fora do contexto dos agentes: as esquecidas e as próprias conversas sobre a memória.
  async findHiddenMessageIds(ownerId: string, messageIds: string[]): Promise<Set<string>> {
    try {
      return new Set(await this.memoryTombstoneRepository.findFingerprints(ownerId, MemoryTombstoneKindEnum.MESSAGE, messageIds))
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.MEMORY_UNAVAILABLE, error })
      return new Set()
    }
  }

  // Depois da resposta gravada e fora da transação dela: se falhar, a conversa sobre a memória só continua visível.
  async hideMessages(ownerId: string, messageIds: string[]): Promise<void> {
    try {
      await this.memoryTombstoneRepository.save(buildMessageTombstones(ownerId, messageIds))
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.MEMORY_UNAVAILABLE, error })
    }
  }

  private async withAvailableMemory(work: () => Promise<string>): Promise<string> {
    try {
      return await work()
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.MEMORY_UNAVAILABLE, error })
      return MEMORY_UNAVAILABLE_REPLY
    }
  }

  private async findItems({ memoryScope, directiveScope }: MemoryControlScopeType): Promise<MemoryItemType[]> {
    const userDirectives = await this.userDirectiveRepository.findActive(
      directiveScope.ownerId,
      buildReadableAccounts(directiveScope),
      buildReadableScopes(directiveScope),
    )
    const memoryFacts = await this.memoryFactRepository.findActive(memoryScope.ownerId, memoryScope.account, memoryScope.scope, new Date(), MAX_LISTED_FACTS)
    return [
      ...userDirectives.map((userDirective) => ({
        code: buildCode(userDirective.id),
        itemKind: MemoryItemKindEnum.DIRECTIVE,
        account: userDirective.account,
        scope: userDirective.scope,
        slot: userDirective.key,
        label: DIRECTIVE_KEY_LABELS[userDirective.key as PreferenceKeyEnum] ?? userDirective.key,
        value: userDirective.value,
        source: userDirective.source,
        recordedAt: userDirective.validFrom,
      })),
      ...memoryFacts.map((memoryFact) => ({
        code: buildCode(memoryFact.id),
        itemKind: MemoryItemKindEnum.FACT,
        account: memoryFact.account,
        scope: memoryFact.scope,
        slot: memoryFact.subject,
        label: memoryFact.subject,
        value: memoryFact.statement,
        factKind: memoryFact.kind,
        source: memoryFact.source,
        recordedAt: memoryFact.recordedAt,
      })),
    ]
  }

  // Corrigir guarda a versão nova e substitui a antiga (histórico preservado); a antiga sai dos resumos como no esquecer.
  private async correct(matchingItems: MemoryItemType[], newValue: string | undefined, memoryControlScope: MemoryControlScopeType): Promise<string> {
    if (matchingItems.length !== 1) return buildAmbiguityReply(matchingItems, 'Me diz qual corrigir pelo código.')
    const [memoryItem] = matchingItems
    if (!newValue?.trim()) return `Qual o valor novo para “${memoryItem.label}”?`
    if (!this.environment.CONVERSATION_MEMORY_ENABLED) return MEMORY_DISABLED_CORRECTION_REPLY
    if (this.findCorrectionRejection(memoryItem, newValue))
      return 'Esse valor eu não guardo: memória não muda permissão, aprovação nem credencial. Nada foi alterado.'
    await this.unitOfWork.run(() => this.replaceItem(memoryItem, newValue.trim(), memoryControlScope))
    this.logger.log({ event: LogEventEnum.MEMORY_ITEM_CORRECTED, kind: memoryItem.itemKind })
    return `Corrigi: “${memoryItem.label}” agora é “${newValue.trim()}” (antes: “${memoryItem.value}”).`
  }

  private findCorrectionRejection(memoryItem: MemoryItemType, newValue: string): string | undefined {
    if (memoryItem.itemKind === MemoryItemKindEnum.DIRECTIVE) return findDirectiveRejection({ key: memoryItem.slot, value: newValue, projectScoped: false })
    return findUnsafeMemoryText(newValue, 300)
  }

  private async replaceItem(memoryItem: MemoryItemType, newValue: string, { memoryScope, requestMessageId }: MemoryControlScopeType): Promise<void> {
    const recordedAt = new Date()
    const source = 'message:' + requestMessageId
    const { account, scope, slot: subjectOrKey } = memoryItem
    if (memoryItem.itemKind === MemoryItemKindEnum.DIRECTIVE)
      await this.userDirectiveRepository.replace({
        ownerId: memoryScope.ownerId,
        account,
        scope,
        key: subjectOrKey,
        value: newValue,
        source,
        validFrom: recordedAt,
      })
    else
      await this.memoryFactRepository.record({
        ownerId: memoryScope.ownerId,
        account,
        scope,
        subject: subjectOrKey,
        statement: newValue,
        // Corrigida pelo dono, uma hipótese passa a ser fato confirmado.
        kind: memoryItem.factKind === MemoryFactKindEnum.HYPOTHESIS ? MemoryFactKindEnum.FACT : memoryItem.factKind!,
        source,
        recordedAt,
      })
    await this.propagateForgotten(memoryScope.ownerId, [mapForgottenVersion(memoryItem)])
  }

  private async deleteItem(ownerId: string, memoryItem: MemoryItemType): Promise<ForgottenVersionType[]> {
    const { account, scope, slot } = memoryItem
    if (memoryItem.itemKind === MemoryItemKindEnum.DIRECTIVE)
      return (await this.userDirectiveRepository.deleteSlot(ownerId, account, scope, slot)).map((userDirective) => ({
        account,
        scope,
        slot,
        value: userDirective.value,
        source: userDirective.source,
      }))
    return (await this.memoryFactRepository.deleteSubject(ownerId, account, scope, slot)).map((memoryFact) => ({
      account,
      scope,
      slot,
      value: memoryFact.statement,
      source: memoryFact.source,
    }))
  }

  // Resumos que vieram da memória esquecida ou cobrem a mensagem de origem perdem o texto; a mensagem de origem sai do
  // contexto dos agentes; o fato esquecido ganha lápide para o resumo não o reimportar.
  private async propagateForgotten(ownerId: string, forgottenVersions: ForgottenVersionType[]): Promise<void> {
    for (const forgottenVersion of forgottenVersions) {
      const sourceMessageId = extractSourceId(forgottenVersion.source, 'message:')
      const sourceSummaryId = extractSourceId(forgottenVersion.source, 'summary:')
      const sourceMoment = sourceMessageId ? await this.findMessageMoment(sourceMessageId) : undefined
      await this.conversationSummaryRepository.clear(ownerId, forgottenVersion.account, forgottenVersion.scope, {
        ids: sourceSummaryId ? [sourceSummaryId] : [],
        moments: sourceMoment ? [sourceMoment] : [],
      })
      await this.memoryTombstoneRepository.save([
        ...buildMessageTombstones(ownerId, sourceMessageId ? [sourceMessageId] : []),
        {
          ownerId,
          kind: MemoryTombstoneKindEnum.FACT,
          fingerprint: buildFactFingerprint(forgottenVersion.account, forgottenVersion.scope, forgottenVersion.slot, forgottenVersion.value),
          forgottenAt: new Date(),
        },
      ])
    }
  }

  private async findMessageMoment(conversationMessageId: string): Promise<Date | undefined> {
    return (await this.conversationHistory.findMessageById(conversationMessageId).catch(() => undefined))?.createdAt
  }
}

function buildCode(id: string): string {
  return id.replace(/-/g, '').slice(0, CODE_LENGTH).toLowerCase()
}

function findMatchingItems(memoryItems: MemoryItemType[], reference: string | undefined): MemoryItemType[] {
  const normalizedReference = normalizeText(reference ?? '')
  if (!normalizedReference) return memoryItems
  const code = CODE_REFERENCE.exec(normalizedReference)?.[1]
  if (code) return memoryItems.filter((memoryItem) => memoryItem.code === code)
  return memoryItems.filter((memoryItem) => normalizeText(`${memoryItem.label} ${memoryItem.slot} ${memoryItem.value}`).includes(normalizedReference))
}

function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

function buildListReply(memoryItems: MemoryItemType[]): string {
  if (!memoryItems.length) return MEMORY_EMPTY_REPLY
  return [
    'O que eu guardo nesta conversa:',
    ...memoryItems.map((memoryItem) => buildItemLine(memoryItem)),
    'Para corrigir, me diz o valor novo. Para apagar, “esquece #código”.',
  ].join('\n')
}

function buildExplainReply(matchingItems: MemoryItemType[]): string {
  if (!matchingItems.length) return 'Não tenho nada guardado sobre isso. O que eu disse veio da conversa recente ou do estado das demandas, não da memória.'
  return ['Isso vem do que eu guardei:', ...matchingItems.map((memoryItem) => buildItemLine(memoryItem))].join('\n')
}

function buildForgetProposal(matchingItems: MemoryItemType[]): string {
  if (matchingItems.length !== 1) return buildAmbiguityReply(matchingItems, 'Me diz qual com “esquece #código”.')
  const [memoryItem] = matchingItems
  return `Vou esquecer “${memoryItem.label}: ${memoryItem.value}”. Para confirmar, manda “esquece #${memoryItem.code}”. ${FORGET_SCOPE_NOTE}`
}

// Opções mínimas: até três, só da memória que a rodada pode ver.
function buildAmbiguityReply(matchingItems: MemoryItemType[], instruction: string): string {
  if (!matchingItems.length) return MEMORY_NOT_FOUND_REPLY
  const options = matchingItems.slice(0, MAX_OPTIONS).map((memoryItem) => `- #${memoryItem.code} ${memoryItem.label}: ${memoryItem.value}`)
  return ['Achei mais de um item:', ...options, instruction].join('\n')
}

function buildItemLine(memoryItem: MemoryItemType): string {
  const kindLabel = memoryItem.factKind ? FACT_KIND_LABELS[memoryItem.factKind] : 'Preferência'
  const hypothesisNote = memoryItem.factKind === MemoryFactKindEnum.HYPOTHESIS ? ' (não uso como decisão)' : ''
  return `- #${memoryItem.code} ${kindLabel} · ${memoryItem.label}: ${memoryItem.value} — ${buildScopeLabel(memoryItem)}; ${buildOriginLabel(memoryItem)}${hypothesisNote}`
}

function buildScopeLabel(memoryItem: MemoryItemType): string {
  if (memoryItem.scope !== GLOBAL_DIRECTIVE_SCOPE) return 'só no projeto ' + memoryItem.scope.slice('project:'.length)
  return memoryItem.account === 'work' ? 'geral do trabalho' : 'geral'
}

function buildOriginLabel(memoryItem: MemoryItemType): string {
  const day = DAY_MONTH_FORMAT.format(memoryItem.recordedAt)
  return memoryItem.source.startsWith('summary:') ? `tirado de um resumo da conversa em ${day}` : `você disse em ${day}`
}

function mapForgottenVersion(memoryItem: MemoryItemType): ForgottenVersionType {
  return { account: memoryItem.account, scope: memoryItem.scope, slot: memoryItem.slot, value: memoryItem.value, source: memoryItem.source }
}

function extractSourceId(source: string, prefix: string): string | undefined {
  return source.startsWith(prefix) ? source.slice(prefix.length) : undefined
}

function buildMessageTombstones(ownerId: string, messageIds: string[]) {
  return messageIds.map((messageId) => ({ ownerId, kind: MemoryTombstoneKindEnum.MESSAGE, fingerprint: messageId, forgottenAt: new Date() }))
}
