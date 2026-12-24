import { ProfileEntryType } from '../types/profile-entry.type.js'

export abstract class ProfileSourcePort {
  abstract findAll(): Promise<ProfileEntryType[]>
}
