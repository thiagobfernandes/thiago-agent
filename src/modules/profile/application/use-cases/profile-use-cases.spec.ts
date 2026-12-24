import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ProfileSourcePort } from '../../domain/ports/profile-source.port.js'
import { ProfileEntryType } from '../../domain/types/profile-entry.type.js'
import { FindProfileEntriesUseCase } from './find-profile-entries.use-case.js'
import { FindProfileSummaryUseCase } from './find-profile-summary.use-case.js'

function buildEntry(id: string, chapter: string): ProfileEntryType {
  return {
    id,
    title: `Título ${id}`,
    chapter,
    kind: 'análise',
    status: 'analise_ou_orientacao',
    question: 'Pergunta?',
    text: `Texto ${id}`,
    version: 'v1',
    baseDate: '2030-01-01',
    weeks: [],
    relatedQueries: ['consulta'],
    sources: [],
  }
}

const PROFILE_SOURCE = { findAll: async () => [buildEntry('A01', 'Mestrado e investigação'), buildEntry('B01', 'Carreira'), buildEntry('B02', 'Carreira')] }

describe('profile use cases', () => {
  it('should summarize every block without the full text', async () => {
    const profileSummaryOutputDTO = await new FindProfileSummaryUseCase(PROFILE_SOURCE as ProfileSourcePort).execute()

    expect(profileSummaryOutputDTO.versions).toEqual(['v1'])
    expect(profileSummaryOutputDTO.items.map((item) => item.id)).toEqual(['A01', 'B01', 'B02'])
    expect(profileSummaryOutputDTO.items[0]).not.toHaveProperty('text')
  })

  it('should read blocks by id (any case) or by chapter (ignoring accents and case)', async () => {
    const findProfileEntriesUseCase = new FindProfileEntriesUseCase(PROFILE_SOURCE as ProfileSourcePort)

    expect((await findProfileEntriesUseCase.execute({ ids: ['a01'] })).map((entry) => entry.id)).toEqual(['A01'])
    expect((await findProfileEntriesUseCase.execute({ chapter: 'mestrado e INVESTIGACAO' })).map((entry) => entry.id)).toEqual(['A01'])
    expect((await findProfileEntriesUseCase.execute({ chapter: 'carreira' })).map((entry) => entry.id)).toEqual(['B01', 'B02'])
    await expect(findProfileEntriesUseCase.execute({})).rejects.toBeInstanceOf(DomainException)
  })
})
