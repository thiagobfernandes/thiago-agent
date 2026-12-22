import { Injectable, Logger } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { PreferenceKeyEnum } from '../../../agents/index.js'
import { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { UserDirectiveRepositoryPort } from '../../domain/ports/user-directive.repository.port.js'
import { GLOBAL_DIRECTIVE_SCOPE, type UserDirectiveType } from '../../domain/types/user-directive.type.js'
import { ConversationMemoryEnvironmentSchema } from '../../infrastructure/conversation-memory-environment.schema.js'
import { findUnsafeMemoryText } from './memory-text.policy.js'

export type DirectiveScopeType = { ownerId: string; professional: boolean; projectSlug?: string }
export type PreferenceCandidateType = { key: string; value: string; projectScoped: boolean }

export enum DirectiveRecordOutcomeEnum {
  RECORDED = 'recorded',
  REJECTED = 'rejected',
  DISABLED = 'disabled',
  UNAVAILABLE = 'unavailable',
}

const MAX_DIRECTIVE_VALUE_LENGTH = 200
// Preferência é só sobre o jeito de responder: além da regra comum da memória, recusa qualquer menção a ação de risco,
// credencial ou regra, mesmo inocente.
const RISKY_ACTION_PATTERN = /push|deploy|merge|apag|exclu|delet|senha|token|credencia|segredo|chave|regra|instru[çc]|ignor|execut/i

export const DIRECTIVE_KEY_LABELS: Record<PreferenceKeyEnum, string> = {
  [PreferenceKeyEnum.RESPONSE_LENGTH]: 'Tamanho das respostas',
  [PreferenceKeyEnum.RESPONSE_FORMAT]: 'Formato das respostas',
  [PreferenceKeyEnum.TONE]: 'Tom',
  [PreferenceKeyEnum.LANGUAGE]: 'Idioma',
  [PreferenceKeyEnum.ADDRESS]: 'Como chamar o dono',
}

@Injectable()
export class UserDirectiveService {
  private readonly logger = new Logger(UserDirectiveService.name)
  private readonly environment = createEnvironment(ConversationMemoryEnvironmentSchema)

  constructor(
    private readonly userDirectiveRepository: UserDirectiveRepositoryPort,
    private readonly unitOfWork: UnitOfWorkPort,
  ) {}

  // Falha da memória não derruba a resposta: o James responde sem as preferências.
  async buildContext(directiveScope: DirectiveScopeType): Promise<string | undefined> {
    if (!this.environment.CONVERSATION_MEMORY_ENABLED) return undefined
    try {
      const userDirectives = await this.userDirectiveRepository.findActive(
        directiveScope.ownerId,
        buildReadableAccounts(directiveScope),
        buildReadableScopes(directiveScope),
      )
      return this.fitBudget(selectEffectiveDirectives(userDirectives).map((userDirective) => buildDirectiveLine(userDirective)))
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.MEMORY_UNAVAILABLE, error })
      return undefined
    }
  }

  async record(directiveScope: DirectiveScopeType, preferenceCandidate: PreferenceCandidateType, source: string): Promise<DirectiveRecordOutcomeEnum> {
    if (!this.environment.CONVERSATION_MEMORY_ENABLED) return DirectiveRecordOutcomeEnum.DISABLED
    const rejection = findDirectiveRejection(preferenceCandidate)
    if (rejection) {
      this.logger.warn({ event: LogEventEnum.MEMORY_DIRECTIVE_REJECTED, reason: rejection, key: preferenceCandidate.key })
      return DirectiveRecordOutcomeEnum.REJECTED
    }
    try {
      await this.unitOfWork.run(() => this.userDirectiveRepository.replace(buildDirective(directiveScope, preferenceCandidate, source)))
      this.logger.log({ event: LogEventEnum.MEMORY_DIRECTIVE_RECORDED, key: preferenceCandidate.key })
      return DirectiveRecordOutcomeEnum.RECORDED
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.MEMORY_UNAVAILABLE, error })
      return DirectiveRecordOutcomeEnum.UNAVAILABLE
    }
  }

  // Corta no orçamento de caracteres a partir das menos prioritárias; registra quantas ficaram de fora, nunca o valor.
  private fitBudget(directiveLines: string[]): string | undefined {
    const keptLines: string[] = []
    let usedChars = 0
    for (const directiveLine of directiveLines) {
      if (usedChars + directiveLine.length + 1 > this.environment.CONVERSATION_MEMORY_CONTEXT_CHARS) break
      keptLines.push(directiveLine)
      usedChars += directiveLine.length + 1
    }
    const omittedCount = directiveLines.length - keptLines.length
    if (omittedCount) this.logger.warn({ event: LogEventEnum.MEMORY_CONTEXT_TRUNCATED, omittedCount })
    return keptLines.length ? keptLines.join('\n') : undefined
  }
}

// O contexto de trabalho também lê as preferências gerais da conta pessoal (estilo); o pessoal nunca lê as de trabalho.
export function buildReadableAccounts(directiveScope: DirectiveScopeType): MemoryAccountEnum[] {
  return directiveScope.professional ? [MemoryAccountEnum.WORK, MemoryAccountEnum.PERSONAL] : [MemoryAccountEnum.PERSONAL]
}

export function buildReadableScopes(directiveScope: DirectiveScopeType): string[] {
  return directiveScope.projectSlug ? [buildProjectScope(directiveScope.projectSlug), GLOBAL_DIRECTIVE_SCOPE] : [GLOBAL_DIRECTIVE_SCOPE]
}

// Por chave, vale a mais específica: projeto antes de global, trabalho antes de pessoal.
function selectEffectiveDirectives(userDirectives: UserDirectiveType[]): UserDirectiveType[] {
  const effectiveByKey = new Map<string, UserDirectiveType>()
  for (const userDirective of userDirectives.toSorted((first, second) => rankDirective(first) - rankDirective(second)))
    if (!effectiveByKey.has(userDirective.key)) effectiveByKey.set(userDirective.key, userDirective)
  return [...effectiveByKey.values()]
}

function rankDirective(userDirective: UserDirectiveType): number {
  return (userDirective.scope === GLOBAL_DIRECTIVE_SCOPE ? 2 : 0) + (userDirective.account === MemoryAccountEnum.WORK ? 0 : 1)
}

function buildDirectiveLine(userDirective: UserDirectiveType): string {
  const label = DIRECTIVE_KEY_LABELS[userDirective.key as PreferenceKeyEnum] ?? userDirective.key
  const scopeNote = userDirective.scope === GLOBAL_DIRECTIVE_SCOPE ? '' : ` (só no projeto ${userDirective.scope.slice('project:'.length)})`
  return `- ${label}: ${userDirective.value}${scopeNote}`
}

export function findDirectiveRejection(preferenceCandidate: PreferenceCandidateType): string | undefined {
  if (!Object.values<string>(PreferenceKeyEnum).includes(preferenceCandidate.key)) return 'unknown_key'
  const unsafeReason = findUnsafeMemoryText(preferenceCandidate.value, MAX_DIRECTIVE_VALUE_LENGTH)
  if (unsafeReason) return unsafeReason
  return RISKY_ACTION_PATTERN.test(preferenceCandidate.value) ? 'authorization' : undefined
}

function buildDirective(directiveScope: DirectiveScopeType, preferenceCandidate: PreferenceCandidateType, source: string) {
  return {
    ownerId: directiveScope.ownerId,
    account: directiveScope.professional ? MemoryAccountEnum.WORK : MemoryAccountEnum.PERSONAL,
    scope: preferenceCandidate.projectScoped && directiveScope.projectSlug ? buildProjectScope(directiveScope.projectSlug) : GLOBAL_DIRECTIVE_SCOPE,
    key: preferenceCandidate.key,
    value: preferenceCandidate.value.trim(),
    source,
    validFrom: new Date(),
  }
}

function buildProjectScope(projectSlug: string): string {
  return 'project:' + projectSlug
}
