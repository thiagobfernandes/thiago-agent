import type { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { IdeaEntity } from '../../domain/entities/idea.entity.js'
import type { IdeaRepositoryPort } from '../../domain/ports/idea.repository.port.js'
import { AmbiguousIdeaException, ComplementIdeaUseCase } from './complement-idea.use-case.js'

function buildIdea(number: number, title = `Ideia ${number}`): IdeaEntity {
  return IdeaEntity.restore({
    ...IdeaEntity.create({ requesterId: 'owner', number, title, summary: 'Resumo', content: 'Texto original' }).toProps(),
    updatedAt: new Date('2026-01-01T12:00:00Z'),
  })
}

function buildUseCase(searchResult: IdeaEntity[] = [], ideaByNumber: IdeaEntity = buildIdea(3)) {
  const ideaRepository = {
    findByNumber: vi.fn(async (_requesterId: string, _number: number) => ideaByNumber),
    findMany: vi.fn(async () => [searchResult, searchResult.length] as [IdeaEntity[], number]),
    save: vi.fn(async (ideaEntity: IdeaEntity) => ideaEntity),
  }
  const unitOfWork = {
    run: async <Result>(work: () => Promise<Result>) => work(),
    afterCommit: async (callback: () => Promise<void> | void) => callback(),
  } satisfies UnitOfWorkPort
  return { ideaRepository, complementIdeaUseCase: new ComplementIdeaUseCase(ideaRepository as unknown as IdeaRepositoryPort, unitOfWork) }
}

describe('ComplementIdeaUseCase', () => {
  it('should append the text and refresh the date when the idea is found by number', async () => {
    const { ideaRepository, complementIdeaUseCase } = buildUseCase()

    const ideaOutputDTO = await complementIdeaUseCase.execute({ requesterId: 'owner', number: 3, text: 'com modo offline' })

    expect(ideaRepository.findByNumber).toHaveBeenCalledWith('owner', 3)
    expect(ideaRepository.save.mock.calls[0][0].content).toContain('Texto original\n\n[Complemento em')
    expect(ideaRepository.save.mock.calls[0][0].content).toContain('com modo offline')
    expect(ideaOutputDTO.number).toBe(3)
    expect(ideaOutputDTO.updatedAt.getTime()).toBeGreaterThan(new Date('2026-01-01T12:00:00Z').getTime())
  })

  it('should complement the only idea that matches the keyword, searching just the requester ideas', async () => {
    const { ideaRepository, complementIdeaUseCase } = buildUseCase([buildIdea(5, 'App de receitas')])

    const ideaOutputDTO = await complementIdeaUseCase.execute({ requesterId: 'owner', keyword: 'receitas', text: 'com vídeo' })

    expect(ideaRepository.findMany).toHaveBeenCalledWith(expect.objectContaining({ businessRulesFilter: { requesterId: 'owner' } }))
    expect(ideaOutputDTO).toMatchObject({ number: 5, title: 'App de receitas' })
  })

  it('should throw not found and save nothing when no idea matches the keyword', async () => {
    const { ideaRepository, complementIdeaUseCase } = buildUseCase([])

    await expect(complementIdeaUseCase.execute({ requesterId: 'owner', keyword: 'viagem', text: 'x' })).rejects.toMatchObject({
      status: ExceptionStatusEnum.NOT_FOUND,
    })
    expect(ideaRepository.save).not.toHaveBeenCalled()
  })

  it('should throw conflict with the candidates and save nothing when more than one idea matches', async () => {
    const { ideaRepository, complementIdeaUseCase } = buildUseCase([buildIdea(1), buildIdea(2)])

    const error = await complementIdeaUseCase.execute({ requesterId: 'owner', keyword: 'ideia', text: 'x' }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(AmbiguousIdeaException)
    expect((error as AmbiguousIdeaException).status).toBe(ExceptionStatusEnum.CONFLICT)
    expect((error as AmbiguousIdeaException).candidates.map((candidate) => candidate.number)).toEqual([1, 2])
    expect(ideaRepository.save).not.toHaveBeenCalled()
  })

  it('should reject when neither number nor keyword is given', async () => {
    const { complementIdeaUseCase } = buildUseCase()

    await expect(complementIdeaUseCase.execute({ requesterId: 'owner', text: 'x' })).rejects.toBeInstanceOf(DomainException)
  })
})
