import { DomainException } from '../../../shared/domain/exceptions/domain.exception.js'
import { findWorkByDoi, searchWorks } from './academic-search.client.js'

function mockFetch(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('searchWorks', () => {
  it('should rebuild the abstract and shorten the author list when the source returns a work', async () => {
    const authorships = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => ({ author: { display_name: name } }))
    mockFetch({
      results: [{ title: 'ReAct', publication_year: 2022, authorships, is_retracted: false, abstract_inverted_index: { act: [2], Models: [0], can: [1] } }],
    })

    const [academicWork] = await searchWorks({ query: 'react agents', limit: 5 })

    expect(academicWork).toMatchObject({ title: 'ReAct', year: 2022, isRetracted: false, abstract: 'Models can act' })
    expect(academicWork.authors).toEqual(['A', 'B', 'C', 'D', 'E', 'et al.'])
  })

  it('should send the year filter and the key only when they are provided', async () => {
    vi.stubEnv('OPENALEX_API_KEY', 'openalex-key')
    const fetchMock = mockFetch({ results: [] })

    await searchWorks({ query: 'rag evaluation', fromYear: 2024, limit: 3 })

    const searchParams = new URL(fetchMock.mock.calls[0][0] as string).searchParams
    expect(Object.fromEntries(searchParams)).toMatchObject({
      search: 'rag evaluation',
      'per-page': '3',
      filter: 'from_publication_date:2024-01-01',
      api_key: 'openalex-key',
    })
  })

  it('should not expose the key in the error when the source fails', async () => {
    vi.stubEnv('OPENALEX_API_KEY', 'openalex-key')
    mockFetch({}, 429)

    const error: DomainException = await searchWorks({ query: 'rag', limit: 1 }).then(
      () => expect.unreachable(),
      (searchError) => searchError,
    )

    expect(error).toBeInstanceOf(DomainException)
    expect(error.detail).toBe('api.openalex.org answered 429')
  })
})

describe('findWorkByDoi', () => {
  it('should return retraction notices and encode the DOI when it comes as a link', async () => {
    const fetchMock = mockFetch({
      message: {
        title: ['Paper'],
        author: [{ given: 'Ana', family: 'Lima' }],
        issued: { 'date-parts': [[2020, 1]] },
        DOI: '10.1/x',
        'updated-by': [{ type: 'retraction', DOI: '10.1/y' }],
      },
    })

    const academicWork = await findWorkByDoi('https://doi.org/10.1/x')

    expect(fetchMock.mock.calls[0][0]).toBe('https://api.crossref.org/works/10.1%2Fx')
    expect(academicWork).toMatchObject({ title: 'Paper', authors: ['Ana Lima'], year: 2020, notices: ['retraction: 10.1/y'] })
  })

  it('should return undefined when the DOI does not exist', async () => {
    mockFetch({}, 404)

    await expect(findWorkByDoi('10.9999/fake')).resolves.toBeUndefined()
  })
})
