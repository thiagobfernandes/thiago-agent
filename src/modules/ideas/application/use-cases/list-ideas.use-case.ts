import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { IdeaRepositoryPort } from '../../domain/ports/idea.repository.port.js'
import { IdeaOutputDTO } from '../dtos/idea-output.dto.js'
import { ListIdeasDTO } from '../dtos/list-ideas.dto.js'

const DEFAULT_LIST_LIMIT = 20

@Injectable()
export class ListIdeasUseCase implements UseCasePort<ListIdeasDTO, IdeaOutputDTO[]> {
  constructor(private readonly ideaRepository: IdeaRepositoryPort) {}

  // Sempre filtrado pelo solicitante: uma pessoa nunca vê a ideia de outra.
  async execute(listIdeasDTO: ListIdeasDTO): Promise<IdeaOutputDTO[]> {
    const [ideaEntities] = await this.ideaRepository.findMany({
      businessRulesFilter: { requesterId: listIdeasDTO.requesterId },
      order: { createdAt: 'DESC' },
      page: 1,
      pageSize: listIdeasDTO.limit ?? DEFAULT_LIST_LIMIT,
    })
    return ideaEntities.map((ideaEntity) => IdeaOutputDTO.fromEntity(ideaEntity))
  }
}
