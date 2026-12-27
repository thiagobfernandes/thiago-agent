import type { HumanDecisionStatusEnum } from '../enums/human-decision-status.enum.js'

export type HumanDecisionOptionType = { key: string; label: string }

// Pergunta que parou uma tarefa e a resposta do dono. A linha é a fonte oficial da pendência: sobrevive a restart e liga
// pergunta, versão, execução que parou e execução que continuou.
export type HumanDecisionType = {
  id: string
  projectId: string
  projectTaskId: string
  executionTaskId: string
  account: string
  requesterId?: string
  questionVersion: number
  question: string
  options: HumanDecisionOptionType[]
  status: HumanDecisionStatusEnum
  createdAt: Date
  sentAt?: Date
  answeredAt?: Date
  answeredBy?: string
  responseMessageId?: string
  response?: string
  resumedExecutionTaskId?: string
  resumedAt?: Date
}

export type CreateHumanDecisionType = Pick<
  HumanDecisionType,
  'projectId' | 'projectTaskId' | 'executionTaskId' | 'account' | 'requesterId' | 'question' | 'options'
>

export type HumanDecisionAnswerType = { response: string; answeredBy: string; responseMessageId?: string }
