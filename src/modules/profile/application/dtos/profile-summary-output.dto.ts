import { ProfileEntryType } from '../../domain/types/profile-entry.type.js'

export class ProfileSummaryItemOutputDTO {
  id!: string
  title!: string
  chapter!: string
  kind!: string
  status!: string
  question!: string
  relatedQueries!: string[]

  static fromEntry(profileEntry: ProfileEntryType): ProfileSummaryItemOutputDTO {
    const profileSummaryItemOutputDTO = new ProfileSummaryItemOutputDTO()
    profileSummaryItemOutputDTO.id = profileEntry.id
    profileSummaryItemOutputDTO.title = profileEntry.title
    profileSummaryItemOutputDTO.chapter = profileEntry.chapter
    profileSummaryItemOutputDTO.kind = profileEntry.kind
    profileSummaryItemOutputDTO.status = profileEntry.status
    profileSummaryItemOutputDTO.question = profileEntry.question
    profileSummaryItemOutputDTO.relatedQueries = profileEntry.relatedQueries
    return profileSummaryItemOutputDTO
  }
}

export type ProfileSummaryOutputDTO = {
  versions: string[]
  baseDates: string[]
  items: ProfileSummaryItemOutputDTO[]
}
