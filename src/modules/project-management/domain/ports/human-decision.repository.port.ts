import type { CreateHumanDecisionType, HumanDecisionAnswerType, HumanDecisionType } from '../types/human-decision.type.js'

export abstract class HumanDecisionRepositoryPort {
  // Versão = última da tarefa + 1. Chamado com a demanda travada; o índice único é a última defesa.
  abstract append(createHumanDecision: CreateHumanDecisionType): Promise<HumanDecisionType>
  // Mais antigas primeiro.
  abstract findManyByTask(projectTaskId: string): Promise<HumanDecisionType[]>
  abstract findPending(): Promise<HumanDecisionType[]>
  // Atômico: só a primeira resposta a uma pergunta pendente devolve true.
  abstract claimAnswer(humanDecisionId: string, humanDecisionAnswer: HumanDecisionAnswerType): Promise<boolean>
  abstract linkExecution(humanDecisionId: string, resumedExecutionTaskId: string): Promise<void>
  abstract markSent(executionTaskId: string): Promise<void>
  abstract markResumed(resumedExecutionTaskId: string): Promise<void>
  abstract supersedePending(projectTaskId: string): Promise<void>
}
