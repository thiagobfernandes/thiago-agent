import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { IdeaEntity } from '../../domain/entities/idea.entity.js'
import type { IdeaRepositoryPort } from '../../domain/ports/idea.repository.port.js'
import { SearchIdeasUseCase } from './search-ideas.use-case.js'

const ideaEntities = [
  IdeaEntity.create({ requesterId: 'owner', number: 1, title: 'App de receitas', summary: 'Sugere pratos', content: 'Quero um app com lista de compras' }),
  IdeaEntity.create({ requesterId: 'owner', number: 2, title: 'Blog', summary: 'Escrever sobre agentes', content: 'Um blog técnico' }),
  IdeaEntity.create({ requesterId: 'other', number: 1, title: 'Compras do mês', summary: 'Planilha', content: 'compras' }),
]

// Simula o que o banco faz com search (OR de ILIKE nos campos) + businessRulesFilter (AND).
function buildUseCase() {
  const ideaRepository = {
    findMany: vi.fn(async (query: Parameters<IdeaRepositoryPort['findMany']>[0]) => {
      const search = query.search as Record<'title' | 'summary' | 'content', string>
      const found = ideaEntities.filter(
        (ideaEntity) =>
          ideaEntity.requesterId === query.businessRulesFilter?.requesterId &&
          (['title', 'summary', 'content'] as const).some((field) => ideaEntity[field].toLowerCase().includes(search[field].toLowerCase())),
      )
      return [found, found.length] as [IdeaEntity[], number]
    }),
  }
  return { ideaRepository, searchIdeasUseCase: new SearchIdeasUseCase(ideaRepository as unknown as IdeaRepositoryPort) }
}

describe('SearchIdeasUseCase', () => {
  it('should search the keyword in title, summary and content of the requester ideas', async () => {
    const { ideaRepository, searchIdeasUseCase } = buildUseCase()

    await searchIdeasUseCase.execute({ requesterId: 'owner', keyword: ' compras ' })

    expect(ideaRepository.findMany).toHaveBeenCalledWith({
      search: { title: 'compras', summary: 'compras', content: 'compras' },
      businessRulesFilter: { requesterId: 'owner' },
      order: { createdAt: 'DESC' },
      page: 1,
      pageSize: 10,
    })
  })

  it('should find the idea when the keyword is only in its content', async () => {
    const { searchIdeasUseCase } = buildUseCase()

    const ideaOutputDTOs = await searchIdeasUseCase.execute({ requesterId: 'owner', keyword: 'compras' })

    expect(ideaOutputDTOs.map((ideaOutputDTO) => ideaOutputDTO.number)).toEqual([1])
  })

  it('should not return ideas of another requester when the keyword matches them', async () => {
    const { searchIdeasUseCase } = buildUseCase()

    const ideaOutputDTOs = await searchIdeasUseCase.execute({ requesterId: 'owner', keyword: 'planilha' })

    expect(ideaOutputDTOs).toEqual([])
  })

  it('should return an empty list when nothing matches the keyword', async () => {
    const { searchIdeasUseCase } = buildUseCase()

    const ideaOutputDTOs = await searchIdeasUseCase.execute({ requesterId: 'owner', keyword: 'viagem' })

    expect(ideaOutputDTOs).toEqual([])
  })

  it('should reject without searching when the keyword is empty', async () => {
    const { ideaRepository, searchIdeasUseCase } = buildUseCase()

    await expect(searchIdeasUseCase.execute({ requesterId: 'owner', keyword: '  ' })).rejects.toBeInstanceOf(DomainException)
    expect(ideaRepository.findMany).not.toHaveBeenCalled()
  })
})
