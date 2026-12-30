import { RepositoryPort } from '../../../../shared/domain/ports/repository.port.js'
import { IdeaEntity } from '../entities/idea.entity.js'
import { IdeaFilterType } from '../types/idea-filter.type.js'

export abstract class IdeaRepositoryPort extends RepositoryPort<IdeaEntity, IdeaFilterType> {
  /** Próximo número curto ('#3') das ideias desse solicitante. */
  abstract findNextNumber(requesterId: string): Promise<number>
  abstract findByNumber(requesterId: string, number: number): Promise<IdeaEntity>
}
