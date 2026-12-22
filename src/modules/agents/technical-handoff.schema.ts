import { z } from 'zod'

export enum HandoffOutcomeEnum {
  DECISION = 'decision',
  INSUFFICIENT_EVIDENCE = 'insufficient_evidence',
  NEEDS_INTERVENTION = 'needs_intervention',
}

// Evidência é referência a arquivo do escopo (caminho relativo, com linhas opcionais), nunca trecho de código.
const EvidenceReferenceSchema = z.string().trim().min(1).max(300)

// O modelo sugere destino e pergunta; identificadores, remetente e etapa vêm do runtime, e o grafo aceita ou recusa.
export const HandoffRequestSchema = z.object({
  to: z.string().trim().min(1).max(40),
  reason: z.string().trim().min(1).max(300),
  question: z.string().trim().min(1).max(600),
  evidence: z.array(EvidenceReferenceSchema).max(10),
})

export const HandoffAnswerSchema = z.object({
  outcome: z.enum(HandoffOutcomeEnum),
  answer: z.string().trim().min(1).max(1500),
  evidence: z.array(EvidenceReferenceSchema).max(10),
})

export type HandoffRequestType = z.infer<typeof HandoffRequestSchema>
export type HandoffAnswerType = z.infer<typeof HandoffAnswerSchema>
