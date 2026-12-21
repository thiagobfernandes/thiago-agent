import { Injectable } from '@nestjs/common'
import { AgentKnowledgePort } from '../../../shared/agent-kit/application/ports/agent-knowledge.port.js'
import { AgentKnowledgeType } from '../../../shared/agent-kit/domain/agent-knowledge.type.js'
import { FindKnowledgeByIdsUseCase } from '../../knowledge/index.js'

@Injectable()
export class LibraryAgentKnowledgeAdapter extends AgentKnowledgePort {
  constructor(private readonly findKnowledgeByIdsUseCase: FindKnowledgeByIdsUseCase) {
    super()
  }

  async findManyByIds(knowledgeIds: readonly string[]): Promise<AgentKnowledgeType[]> {
    return this.findKnowledgeByIdsUseCase.execute(knowledgeIds)
  }
}
