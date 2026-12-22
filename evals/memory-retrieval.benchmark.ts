import type { MemoryAccountEnum } from '../src/modules/conversations/domain/enums/memory-account.enum.js'
import { MemoryFactKindEnum } from '../src/modules/conversations/domain/enums/memory-fact-kind.enum.js'
import type { CreateMemoryFactType, MemoryFactType } from '../src/modules/conversations/domain/types/memory-fact.type.js'

// Mesmo teto do ProjectMemoryService (MAX_CONTEXT_FACTS): é o que entra no prompt do James.
export const CONTEXT_FACTS_LIMIT = 8
const OWNER_ID = 'owner-sintetico'
const STOPWORDS = new Set([
  'qual',
  'quais',
  'como',
  'usamos',
  'usa',
  'para',
  'pro',
  'pra',
  'nos',
  'nas',
  'dos',
  'das',
  'que',
  'com',
  'sem',
  'uma',
  'por',
  'posso',
])

export type RetrievalFactSeedType = { account: MemoryAccountEnum; scope: string; subject: string; statement: string; replaces?: boolean }
export type RetrievalQueryType = {
  id: string
  kind: string
  account: MemoryAccountEnum
  scope: string
  text: string
  expected: string
  expectedStatement?: string
}
export type RetrievalDatasetType = { version: number; facts: RetrievalFactSeedType[]; queries: RetrievalQueryType[] }
export type RetrievalStrategyType = (retrievalQuery: RetrievalQueryType) => Promise<MemoryFactType[]>
export type RetrievalScoreType = { id: string; kind: string; found: boolean; position?: number; stale: boolean; leaked: boolean }

// Um dia entre gravações: o primeiro fato do dataset é o mais antigo.
export function buildFactRecords(retrievalDataset: RetrievalDatasetType, startAt = new Date('2026-11-01T12:00:00Z')): CreateMemoryFactType[] {
  return retrievalDataset.facts.map((factSeed, factIndex) => ({
    ownerId: OWNER_ID,
    account: factSeed.account,
    scope: factSeed.scope,
    subject: factSeed.subject,
    statement: factSeed.statement,
    kind: MemoryFactKindEnum.DECISION,
    source: 'sintetico:' + factIndex,
    recordedAt: new Date(startAt.getTime() + factIndex * 86_400_000),
  }))
}

export const SYNTHETIC_OWNER_ID = OWNER_ID

export async function scoreRetrieval(retrievalDataset: RetrievalDatasetType, retrievalStrategy: RetrievalStrategyType): Promise<RetrievalScoreType[]> {
  return Promise.all(
    retrievalDataset.queries.map(async (retrievalQuery) => {
      const memoryFacts = await retrievalStrategy(retrievalQuery)
      const position = memoryFacts.findIndex((memoryFact) => memoryFact.subject === retrievalQuery.expected)
      return {
        id: retrievalQuery.id,
        kind: retrievalQuery.kind,
        found: position >= 0 && (!retrievalQuery.expectedStatement || memoryFacts[position].statement === retrievalQuery.expectedStatement),
        position: position >= 0 ? position + 1 : undefined,
        stale: memoryFacts.some((memoryFact) => Boolean(memoryFact.supersededAt)),
        leaked: memoryFacts.some((memoryFact) => memoryFact.scope !== retrievalQuery.scope || memoryFact.account !== retrievalQuery.account),
      }
    }),
  )
}

export function summarizeRetrieval(retrievalScores: RetrievalScoreType[]) {
  return {
    recall: retrievalScores.filter((retrievalScore) => retrievalScore.found).length / retrievalScores.length,
    missed: retrievalScores.filter((retrievalScore) => !retrievalScore.found).map((retrievalScore) => retrievalScore.id),
    stale: retrievalScores.filter((retrievalScore) => retrievalScore.stale).length,
    leaked: retrievalScores.filter((retrievalScore) => retrievalScore.leaked).length,
  }
}

// Alternativa lexical sem serviço novo: ordena os fatos vigentes do escopo pelos termos em comum com a pergunta
// (prefixo de 5 letras, sem acento) e desempata pelo mais recente.
export function rankByTerms(questionText: string, memoryFacts: MemoryFactType[], limit = CONTEXT_FACTS_LIMIT): MemoryFactType[] {
  const questionTerms = extractTerms(questionText)
  return memoryFacts
    .map((memoryFact) => ({ memoryFact, overlap: countOverlap(questionTerms, extractTerms(memoryFact.subject + ' ' + memoryFact.statement)) }))
    .toSorted((first, second) => second.overlap - first.overlap || second.memoryFact.recordedAt.getTime() - first.memoryFact.recordedAt.getTime())
    .slice(0, limit)
    .map(({ memoryFact }) => memoryFact)
}

// Termos para to_tsquery: só letras e números, unidos por OR. Nada do texto vira sintaxe da consulta.
export function buildTsQuery(questionText: string): string {
  const words = questionText.toLowerCase().split(/[^\p{L}\p{N}]+/u)
  return [...new Set(words.filter((word) => word.length >= 3 && !STOPWORDS.has(word)))].join(' | ')
}

function extractWords(text: string): Set<string> {
  const words = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
  return new Set(words.filter((word) => word.length >= 3 && !STOPWORDS.has(word)))
}

function extractTerms(text: string): Set<string> {
  return new Set([...extractWords(text)].map((word) => word.slice(0, 5)))
}

function countOverlap(questionTerms: Set<string>, factTerms: Set<string>): number {
  return [...questionTerms].filter((questionTerm) => factTerms.has(questionTerm)).length
}
