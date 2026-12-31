import type { DevSessionChangesType, DevSessionType } from '../types/dev-session.type.js'

export abstract class DevSessionRepositoryPort {
  abstract create(devSession: DevSessionType): Promise<void>
  // Só os campos informados: a rodada em segundo plano e a mensagem nova gravam ao mesmo tempo.
  abstract update(id: string, devSessionChanges: DevSessionChangesType): Promise<void>
  abstract findLatest(ownerId: string, projectSlug?: string): Promise<DevSessionType | undefined>
}
