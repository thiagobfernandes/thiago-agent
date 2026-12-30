import { Injectable } from '@nestjs/common'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { IdeaEntity } from '../../domain/entities/idea.entity.js'
import { IdeaRepositoryPort } from '../../domain/ports/idea.repository.port.js'
import { IdeaOutputDTO } from '../dtos/idea-output.dto.js'
import { RegisterIdeaDTO } from '../dtos/register-idea.dto.js'

@Injectable()
export class RegisterIdeaUseCase implements UseCasePort<RegisterIdeaDTO, IdeaOutputDTO> {
  constructor(
    private readonly ideaRepository: IdeaRepositoryPort,
    private readonly unitOfWork: UnitOfWorkPort,
  ) {}

  async execute(registerIdeaDTO: RegisterIdeaDTO): Promise<IdeaOutputDTO> {
    return this.unitOfWork.run(async () => {
      const number = await this.ideaRepository.findNextNumber(registerIdeaDTO.requesterId)
      const ideaEntity = await this.ideaRepository.save(IdeaEntity.create({ ...registerIdeaDTO, number }))
      return IdeaOutputDTO.fromEntity(ideaEntity)
    })
  }
}
