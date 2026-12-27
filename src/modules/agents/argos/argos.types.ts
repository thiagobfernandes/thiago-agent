import type { z } from 'zod'
import type { AgentProviderEnum } from '../../../shared/agent-kit/domain/agent-provider.enum.js'
import type { ArgosOutputSchema } from './argos.definition.js'

export type ArgosInputType = {
  goal: string
  answer: string
  evidence: string
  previousFollowUps: string[]
  provider?: AgentProviderEnum
  model?: string
}

export type ArgosOutputType = z.infer<typeof ArgosOutputSchema>
