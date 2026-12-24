import { Injectable } from '@nestjs/common'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ProfileSourcePort } from '../../domain/ports/profile-source.port.js'
import { ProfileEntryType } from '../../domain/types/profile-entry.type.js'
import { FindProfileEntriesDTO } from '../dtos/find-profile-entries.dto.js'

export const MAX_PROFILE_ENTRIES_PER_READ = 12

@Injectable()
export class FindProfileEntriesUseCase {
  constructor(private readonly profileSource: ProfileSourcePort) {}

  async execute(findProfileEntriesDTO: FindProfileEntriesDTO): Promise<ProfileEntryType[]> {
    this.validateRequest(findProfileEntriesDTO)
    const profileEntries = await this.profileSource.findAll()
    return profileEntries.filter((profileEntry) => isRequested(profileEntry, findProfileEntriesDTO)).slice(0, MAX_PROFILE_ENTRIES_PER_READ)
  }

  private validateRequest({ ids, chapter }: FindProfileEntriesDTO): void {
    if (ids?.length || chapter?.trim()) return
    throw new DomainException('find-profile-entries', 'invalid payload', 'ids or chapter is required', ExceptionStatusEnum.BAD_REQUEST)
  }
}

function isRequested(profileEntry: ProfileEntryType, { ids, chapter }: FindProfileEntriesDTO): boolean {
  const normalizedIds = (ids ?? []).map((id) => id.trim().toUpperCase())
  if (normalizedIds.includes(profileEntry.id.toUpperCase())) return true
  return Boolean(chapter?.trim()) && normalizeText(profileEntry.chapter) === normalizeText(chapter ?? '')
}

function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase()
}
