import { DebatePerspectiveEnum } from './debate-perspective.enum.js'
import type { DebateOpinionOutputType } from './debate-opinion.definition.js'

// Contexto curto e autorizado: o problema que o dono descreveu e, quando houver, o projeto pessoal da conversa.
export type DebateBriefType = {
  problem: string
  projectName?: string
}

export type DebateOpinionInputType = {
  perspective: DebatePerspectiveEnum
  brief: DebateBriefType
}

export type DebateOpinionRecordType = {
  perspective: DebatePerspectiveEnum
  opinion: DebateOpinionOutputType
}

export type DebateSynthesisInputType = {
  brief: DebateBriefType
  opinions: DebateOpinionRecordType[]
  missingPerspectives: DebatePerspectiveEnum[]
}
