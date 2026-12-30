import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { IdeaRepositoryPort } from '../../domain/ports/idea.repository.port.js'
import { IdeaOutputDTO } from '../dtos/idea-output.dto.js'
import { SearchIdeasDTO } from '../dtos/search-ideas.dto.js'

const DEFAULT_SEARCH_LIMIT = 10

@Injectable()
export class SearchIdeasUseCase implements UseCasePort<SearchIdeasDTO, IdeaOutputDTO[]> {
  constructor(private readonly ideaRepository: IdeaRepositoryPort) {}

  /** Busca por palavra no título, no resumo e no texto, só nas ideias do solicitante. Lista vazia quando nada casa. */
  async execute(searchIdeasDTO: SearchIdeasDTO): Promise<IdeaOutputDTO[]> {
    const keyword = this.validateKeyword(searchIdeasDTO.keyword)
    const [ideaEntities] = await this.ideaRepository.findMany({
      search: { title: keyword, summary: keyword, content: keyword },
      businessRulesFilter: { requesterId: searchIdeasDTO.requesterId },
      order: { createdAt: 'DESC' },
      page: 1,
      pageSize: searchIdeasDTO.limit ?? DEFAULT_SEARCH_LIMIT,
    })
    return ideaEntities.map((ideaEntity) => IdeaOutputDTO.fromEntity(ideaEntity))
  }

  private validateKeyword(keyword: string | undefined): string {
    const trimmedKeyword = keyword?.trim()
    if (!trimmedKeyword) {
      throw new DomainException('search-ideas', 'invalid payload', 'keyword is required', ExceptionStatusEnum.BAD_REQUEST)
    }
    return trimmedKeyword
  }
}
