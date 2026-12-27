import { randomUUID } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { IsNull, Repository } from 'typeorm'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { HumanDecisionStatusEnum as Status } from '../../domain/enums/human-decision-status.enum.js'
import { HumanDecisionRepositoryPort } from '../../domain/ports/human-decision.repository.port.js'
import type { CreateHumanDecisionType, HumanDecisionAnswerType, HumanDecisionType } from '../../domain/types/human-decision.type.js'
import { HumanDecisionOrmEntity } from './human-decision.orm-entity.js'

@Injectable()
export class HumanDecisionTypeormRepository extends HumanDecisionRepositoryPort {
  constructor(private readonly transactionalManager: TransactionalManager) {
    super()
  }

  private get repository(): Repository<HumanDecisionOrmEntity> {
    return this.transactionalManager.manager.getRepository(HumanDecisionOrmEntity)
  }

  async append(createHumanDecision: CreateHumanDecisionType): Promise<HumanDecisionType> {
    const latest = (await this.findManyByTask(createHumanDecision.projectTaskId)).at(-1)
    const humanDecision: HumanDecisionType = {
      ...createHumanDecision,
      id: randomUUID(),
      questionVersion: (latest?.questionVersion ?? 0) + 1,
      status: Status.PENDING,
      createdAt: new Date(),
    }
    await this.repository.insert(HumanDecisionOrmEntity.fromModel(humanDecision))
    return humanDecision
  }

  async findManyByTask(projectTaskId: string): Promise<HumanDecisionType[]> {
    const humanDecisionOrmEntities = await this.repository.find({ where: { projectTaskId }, order: { questionVersion: 'ASC' } })
    return humanDecisionOrmEntities.map((humanDecisionOrmEntity) => humanDecisionOrmEntity.toModel())
  }

  async findPending(): Promise<HumanDecisionType[]> {
    const humanDecisionOrmEntities = await this.repository.find({ where: { status: Status.PENDING }, order: { createdAt: 'ASC' } })
    return humanDecisionOrmEntities.map((humanDecisionOrmEntity) => humanDecisionOrmEntity.toModel())
  }

  async claimAnswer(humanDecisionId: string, { response, answeredBy, responseMessageId }: HumanDecisionAnswerType): Promise<boolean> {
    const { affected } = await this.repository.update(
      { id: humanDecisionId, status: Status.PENDING },
      { status: Status.ANSWERED, response, answeredBy, responseMessageId: responseMessageId ?? null, answeredAt: new Date() },
    )
    return affected === 1
  }

  async linkExecution(humanDecisionId: string, resumedExecutionTaskId: string): Promise<void> {
    await this.repository.update({ id: humanDecisionId }, { resumedExecutionTaskId })
  }

  async markSent(executionTaskId: string): Promise<void> {
    await this.repository.update({ executionTaskId, sentAt: IsNull() }, { sentAt: new Date() })
  }

  async markResumed(resumedExecutionTaskId: string): Promise<void> {
    await this.repository.update({ resumedExecutionTaskId, status: Status.ANSWERED }, { status: Status.RESUMED, resumedAt: new Date() })
  }

  async supersedePending(projectTaskId: string): Promise<void> {
    await this.repository.update({ projectTaskId, status: Status.PENDING }, { status: Status.SUPERSEDED })
  }
}
