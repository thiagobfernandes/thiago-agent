import { ExceptionStatusEnum } from '../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../shared/domain/exceptions/domain.exception.js'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { AcademicSearchEnvironmentSchema } from './academic-search-environment.schema.js'

const OPENALEX_WORKS_URL = 'https://api.openalex.org/works'
const CROSSREF_WORKS_URL = 'https://api.crossref.org/works'
const OPENALEX_FIELDS = 'title,publication_year,doi,type,cited_by_count,is_retracted,authorships,primary_location,open_access,abstract_inverted_index'
const REQUEST_TIMEOUT_MS = 15_000
const MAX_AUTHORS = 5
const MAX_ABSTRACT_LENGTH = 1_200
const DOI_PREFIX_PATTERN = /^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:)/i

export type SearchWorksType = { query: string; fromYear?: number; limit: number }

export type AcademicWorkType = {
  title?: string
  authors: string[]
  year?: number
  venue?: string
  type?: string
  doi?: string
  citedByCount?: number
  isRetracted?: boolean
  openAccessUrl?: string
  abstract?: string
  notices?: string[]
}

type OpenAlexWorkType = {
  title?: string | null
  publication_year?: number | null
  doi?: string | null
  type?: string | null
  cited_by_count?: number
  is_retracted?: boolean
  authorships?: Array<{ author?: { display_name?: string | null } }>
  primary_location?: { source?: { display_name?: string | null } | null } | null
  open_access?: { oa_url?: string | null }
  abstract_inverted_index?: Record<string, number[]> | null
}

type CrossrefWorkType = {
  title?: string[]
  author?: Array<{ given?: string; family?: string; name?: string }>
  issued?: { 'date-parts'?: Array<Array<number | null>> }
  'container-title'?: string[]
  type?: string
  DOI?: string
  'is-referenced-by-count'?: number
  'updated-by'?: Array<{ type?: string; DOI?: string }>
}

export async function searchWorks(searchWorksInput: SearchWorksType): Promise<AcademicWorkType[]> {
  const openAlexResponse = await fetchJson<{ results?: OpenAlexWorkType[] }>(buildSearchUrl(searchWorksInput))
  return (openAlexResponse?.results ?? []).map((openAlexWork) => mapOpenAlexWork(openAlexWork))
}

export async function findWorkByDoi(doi: string): Promise<AcademicWorkType | undefined> {
  const normalizedDoi = doi.trim().replace(DOI_PREFIX_PATTERN, '')
  const crossrefResponse = await fetchJson<{ message?: CrossrefWorkType }>(`${CROSSREF_WORKS_URL}/${encodeURIComponent(normalizedDoi)}`)
  return crossrefResponse?.message ? mapCrossrefWork(crossrefResponse.message) : undefined
}

function buildSearchUrl({ query, fromYear, limit }: SearchWorksType): string {
  const { OPENALEX_API_KEY } = createEnvironment(AcademicSearchEnvironmentSchema)
  const searchParams = new URLSearchParams({ search: query, 'per-page': String(limit), select: OPENALEX_FIELDS })
  if (fromYear) searchParams.set('filter', `from_publication_date:${fromYear}-01-01`)
  if (OPENALEX_API_KEY) searchParams.set('api_key', OPENALEX_API_KEY)
  return `${OPENALEX_WORKS_URL}?${searchParams}`
}

// O erro cita só o host: a URL do OpenAlex leva a chave na query string.
async function fetchJson<Body>(url: string): Promise<Body | undefined> {
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), headers: { accept: 'application/json' } })
  if (response.status === 404) return undefined
  if (!response.ok) {
    throw new DomainException(
      'search-academic-work',
      'academic source failed',
      `${new URL(url).host} answered ${response.status}`,
      ExceptionStatusEnum.INTERNAL,
    )
  }
  return (await response.json()) as Body
}

function mapOpenAlexWork(openAlexWork: OpenAlexWorkType): AcademicWorkType {
  return {
    title: openAlexWork.title ?? undefined,
    authors: limitAuthors((openAlexWork.authorships ?? []).map((authorship) => authorship.author?.display_name ?? '')),
    year: openAlexWork.publication_year ?? undefined,
    venue: openAlexWork.primary_location?.source?.display_name ?? undefined,
    type: openAlexWork.type ?? undefined,
    doi: openAlexWork.doi ?? undefined,
    citedByCount: openAlexWork.cited_by_count,
    isRetracted: openAlexWork.is_retracted,
    openAccessUrl: openAlexWork.open_access?.oa_url ?? undefined,
    abstract: buildAbstract(openAlexWork.abstract_inverted_index ?? {}),
  }
}

function mapCrossrefWork(crossrefWork: CrossrefWorkType): AcademicWorkType {
  return {
    title: crossrefWork.title?.[0],
    authors: limitAuthors((crossrefWork.author ?? []).map((author) => author.name ?? [author.given, author.family].filter(Boolean).join(' '))),
    year: crossrefWork.issued?.['date-parts']?.[0]?.[0] ?? undefined,
    venue: crossrefWork['container-title']?.[0],
    type: crossrefWork.type,
    doi: crossrefWork.DOI ? `https://doi.org/${crossrefWork.DOI}` : undefined,
    citedByCount: crossrefWork['is-referenced-by-count'],
    notices: (crossrefWork['updated-by'] ?? []).map((update) => `${update.type ?? 'update'}: ${update.DOI ?? 'no doi'}`),
  }
}

function limitAuthors(authorNames: string[]): string[] {
  const namedAuthors = authorNames.filter((authorName) => authorName.length > 0)
  if (namedAuthors.length <= MAX_AUTHORS) return namedAuthors
  return [...namedAuthors.slice(0, MAX_AUTHORS), 'et al.']
}

// O OpenAlex entrega o resumo como índice invertido (palavra -> posições).
function buildAbstract(abstractInvertedIndex: Record<string, number[]>): string | undefined {
  const positionedWords = Object.entries(abstractInvertedIndex).flatMap(([word, positions]) => positions.map((position) => ({ word, position })))
  if (positionedWords.length === 0) return undefined
  const abstract = positionedWords
    .sort((firstWord, secondWord) => firstWord.position - secondWord.position)
    .map(({ word }) => word)
    .join(' ')
  return abstract.slice(0, MAX_ABSTRACT_LENGTH)
}
