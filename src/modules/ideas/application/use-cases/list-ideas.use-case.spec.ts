import { IdeaEntity } from '../../domain/entities/idea.entity.js'
import type { IdeaRepositoryPort } from '../../domain/ports/idea.repository.port.js'
import { ListIdeasUseCase } from './list-ideas.use-case.js'

function buildUseCase(ideaEntities: IdeaEntity[]) {
  const ideaRepository = { findMany: vi.fn(async () => [ideaEntities, ideaEntities.length]) }
  return { ideaRepository, listIdeasUseCase: new ListIdeasUseCase(ideaRepository as unknown as IdeaRepositoryPort) }
}

describe('ListIdeasUseCase', () => {
  it('should list only the requester ideas, newest first, when listing', async () => {
    const ideaEntity = IdeaEntity.create({ requesterId: 'owner', number: 1, title: 'App de receitas', summary: 'Resumo', content: 'Texto' })
    const { ideaRepository, listIdeasUseCase } = buildUseCase([ideaEntity])

    const ideaOutputDTOs = await listIdeasUseCase.execute({ requesterId: 'owner' })

    expect(ideaRepository.findMany).toHaveBeenCalledWith({ businessRulesFilter: { requesterId: 'owner' }, order: { createdAt: 'DESC' }, page: 1, pageSize: 20 })
    expect(ideaOutputDTOs).toEqual([expect.objectContaining({ number: 1, title: 'App de receitas' })])
  })

  it('should return an empty list when the requester has no ideas', async () => {
    const { listIdeasUseCase } = buildUseCase([])

    const ideaOutputDTOs = await listIdeasUseCase.execute({ requesterId: 'owner', limit: 5 })

    expect(ideaOutputDTOs).toEqual([])
  })
})
