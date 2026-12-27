import { randomUUID } from 'node:crypto'
import { HumanDecisionStatusEnum as Status } from '../../domain/enums/human-decision-status.enum.js'
import { HumanDecisionRepositoryPort } from '../../domain/ports/human-decision.repository.port.js'
import type { CreateHumanDecisionType, HumanDecisionAnswerType, HumanDecisionType } from '../../domain/types/human-decision.type.js'

// Mesma semântica do adapter TypeORM, para testes sem banco.
export class HumanDecisionInMemoryRepository extends HumanDecisionRepositoryPort {
  readonly decisions: HumanDecisionType[] = []

  async append(createHumanDecision: CreateHumanDecisionType): Promise<HumanDecisionType> {
    const latest = (await this.findManyByTask(createHumanDecision.projectTaskId)).at(-1)
    const humanDecision: HumanDecisionType = {
      ...createHumanDecision,
      id: randomUUID(),
      questionVersion: (latest?.questionVersion ?? 0) + 1,
      status: Status.PENDING,
      createdAt: new Date(),
    }
    this.decisions.push(humanDecision)
    return { ...humanDecision }
  }

  async findManyByTask(projectTaskId: string): Promise<HumanDecisionType[]> {
    return this.decisions.filter((decision) => decision.projectTaskId === projectTaskId).map((decision) => ({ ...decision }))
  }

  async findPending(): Promise<HumanDecisionType[]> {
    return this.decisions.filter((decision) => decision.status === Status.PENDING).map((decision) => ({ ...decision }))
  }

  async claimAnswer(humanDecisionId: string, humanDecisionAnswer: HumanDecisionAnswerType): Promise<boolean> {
    const pending = this.decisions.find((decision) => decision.id === humanDecisionId && decision.status === Status.PENDING)
    if (!pending) return false
    Object.assign(pending, humanDecisionAnswer, { status: Status.ANSWERED, answeredAt: new Date() })
    return true
  }

  async linkExecution(humanDecisionId: string, resumedExecutionTaskId: string): Promise<void> {
    this.patch((decision) => decision.id === humanDecisionId, { resumedExecutionTaskId })
  }

  async markSent(executionTaskId: string): Promise<void> {
    this.patch((decision) => decision.executionTaskId === executionTaskId && !decision.sentAt, { sentAt: new Date() })
  }

  async markResumed(resumedExecutionTaskId: string): Promise<void> {
    this.patch((decision) => decision.resumedExecutionTaskId === resumedExecutionTaskId && decision.status === Status.ANSWERED, {
      status: Status.RESUMED,
      resumedAt: new Date(),
    })
  }

  async supersedePending(projectTaskId: string): Promise<void> {
    this.patch((decision) => decision.projectTaskId === projectTaskId && decision.status === Status.PENDING, { status: Status.SUPERSEDED })
  }

  private patch(matches: (decision: HumanDecisionType) => boolean, changes: Partial<HumanDecisionType>): void {
    this.decisions.filter(matches).forEach((decision) => Object.assign(decision, changes))
  }
}
