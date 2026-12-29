import type { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import type { IdeaEntity } from '../../domain/entities/idea.entity.js'
import type { IdeaRepositoryPort } from '../../domain/ports/idea.repository.port.js'
import { RegisterIdeaUseCase } from './register-idea.use-case.js'

function buildUseCase(nextNumber = 3) {
  const ideaRepository = {
    findNextNumber: vi.fn(async (_requesterId: string) => nextNumber),
    save: vi.fn(async (ideaEntity: IdeaEntity) => ideaEntity),
  }
  const unitOfWork = {
    run: async <Result>(work: () => Promise<Result>) => work(),
    afterCommit: async (callback: () => Promise<void> | void) => callback(),
  } satisfies UnitOfWorkPort
  return { ideaRepository, registerIdeaUseCase: new RegisterIdeaUseCase(ideaRepository as unknown as IdeaRepositoryPort, unitOfWork) }
}

const registerIdeaDTO = { requesterId: 'owner', title: 'App de receitas', summary: 'Um app que sugere receitas.', content: 'Quero um app que sugere receitas' }

describe('RegisterIdeaUseCase', () => {
  it('should save the idea with the next number of the requester and return the generated title', async () => {
    const { ideaRepository, registerIdeaUseCase } = buildUseCase(3)

    const ideaOutputDTO = await registerIdeaUseCase.execute(registerIdeaDTO)

    expect(ideaRepository.findNextNumber).toHaveBeenCalledWith('owner')
    expect(ideaRepository.save.mock.calls[0][0].toProps()).toMatchObject({ ...registerIdeaDTO, number: 3 })
    expect(ideaOutputDTO).toMatchObject({ number: 3, title: 'App de receitas', summary: 'Um app que sugere receitas.' })
    expect(ideaOutputDTO.createdAt).toBeInstanceOf(Date)
  })

  it('should not expose the original content in the output', async () => {
    const { registerIdeaUseCase } = buildUseCase()

    const ideaOutputDTO = await registerIdeaUseCase.execute(registerIdeaDTO)

    expect(ideaOutputDTO).not.toHaveProperty('content')
  })

  it('should save nothing when the content is empty', async () => {
    const { ideaRepository, registerIdeaUseCase } = buildUseCase()

    await expect(registerIdeaUseCase.execute({ ...registerIdeaDTO, content: ' ' })).rejects.toBeInstanceOf(DomainException)
    expect(ideaRepository.save).not.toHaveBeenCalled()
  })
})
