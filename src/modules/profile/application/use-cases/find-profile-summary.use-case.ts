import { Injectable } from '@nestjs/common'
import { ProfileSourcePort } from '../../domain/ports/profile-source.port.js'
import { ProfileEntryType } from '../../domain/types/profile-entry.type.js'
import { ProfileSummaryItemOutputDTO, ProfileSummaryOutputDTO } from '../dtos/profile-summary-output.dto.js'

@Injectable()
export class FindProfileSummaryUseCase {
  constructor(private readonly profileSource: ProfileSourcePort) {}

  async execute(): Promise<ProfileSummaryOutputDTO> {
    const profileEntries = await this.profileSource.findAll()
    return {
      versions: extractDistinct(profileEntries, (profileEntry) => profileEntry.version),
      baseDates: extractDistinct(profileEntries, (profileEntry) => profileEntry.baseDate),
      items: profileEntries.map((profileEntry) => ProfileSummaryItemOutputDTO.fromEntry(profileEntry)),
    }
  }
}

function extractDistinct(profileEntries: ProfileEntryType[], pick: (profileEntry: ProfileEntryType) => string): string[] {
  return [...new Set(profileEntries.map(pick).filter(Boolean))]
}
