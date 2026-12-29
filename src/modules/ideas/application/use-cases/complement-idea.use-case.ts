import { Injectable } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { IdeaEntity } from '../../domain/entities/idea.entity.js'
import { IdeaRepositoryPort } from '../../domain/ports/idea.repository.port.js'
import { ComplementIdeaDTO } from '../dtos/complement-idea.dto.js'
import { IdeaOutputDTO } from '../dtos/idea-output.dto.js'

const AMBIGUOUS_CANDIDATES_LIMIT = 5

/** Mais de uma ideia casa com a palavra: quem chamou pergunta qual é, mostrando os candidatos. */
export class AmbiguousIdeaException extends DomainException {
  constructor(readonly candidates: IdeaOutputDTO[]) {
    super('complement-idea', 'ambiguous idea', `${candidates.length} ideas match the keyword`, ExceptionStatusEnum.CONFLICT)
  }
}

@Injectable()
export class ComplementIdeaUseCase implements UseCasePort<ComplementIdeaDTO, IdeaOutputDTO> {
  constructor(
    private readonly ideaRepository: IdeaRepositoryPort,
    private readonly unitOfWork: UnitOfWorkPort,
  ) {}

  async execute(complementIdeaDTO: ComplementIdeaDTO): Promise<IdeaOutputDTO> {
    return this.unitOfWork.run(async () => {
      const ideaEntity = await this.findIdea(complementIdeaDTO)
      ideaEntity.complement(complementIdeaDTO.text, { title: complementIdeaDTO.title, summary: complementIdeaDTO.summary })
      return IdeaOutputDTO.fromEntity(await this.ideaRepository.save(ideaEntity))
    })
  }

  private async findIdea({ requesterId, number, keyword }: ComplementIdeaDTO): Promise<IdeaEntity> {
    if (number !== undefined) return this.ideaRepository.findByNumber(requesterId, number)
    const trimmedKeyword = keyword?.trim()
    if (!trimmedKeyword) {
      throw new DomainException('complement-idea', 'invalid payload', 'number or keyword is required', ExceptionStatusEnum.BAD_REQUEST)
    }
    const [ideaEntities, count] = await this.ideaRepository.findMany({
      search: { title: trimmedKeyword, summary: trimmedKeyword, content: trimmedKeyword },
      businessRulesFilter: { requesterId },
      order: { createdAt: 'DESC' },
      page: 1,
      pageSize: AMBIGUOUS_CANDIDATES_LIMIT,
    })
    if (count === 0) {
      throw new DomainException('complement-idea', 'Ideia não encontrada', 'no idea matches the keyword', ExceptionStatusEnum.NOT_FOUND)
    }
    if (count > 1) throw new AmbiguousIdeaException(ideaEntities.map((ideaEntity) => IdeaOutputDTO.fromEntity(ideaEntity)))
    return ideaEntities[0]
  }
}
