import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { validateKnowledgeId } from '../../domain/knowledge-id.validator.js'
import { KnowledgeLibraryPort } from '../../domain/ports/knowledge-library.port.js'
import { KnowledgeType } from '../../domain/types/knowledge.type.js'
import { KnowledgeOutputDTO } from '../dtos/knowledge-output.dto.js'

@Injectable()
export class FindKnowledgeByIdsUseCase implements UseCasePort<readonly string[], KnowledgeOutputDTO[]> {
  constructor(private readonly knowledgeLibrary: KnowledgeLibraryPort) {}

  async execute(knowledgeIds: readonly string[]): Promise<KnowledgeOutputDTO[]> {
    const uniqueKnowledgeIds = [...new Set(knowledgeIds)]
    uniqueKnowledgeIds.forEach((knowledgeId) => validateKnowledgeId(knowledgeId))
    const knowledgeItems = await this.findEveryKnowledge(uniqueKnowledgeIds)
    return knowledgeItems.map((knowledge) => KnowledgeOutputDTO.fromKnowledge(knowledge))
  }

  private async findEveryKnowledge(knowledgeIds: string[]): Promise<KnowledgeType[]> {
    const foundKnowledge = await Promise.all(knowledgeIds.map((knowledgeId) => this.knowledgeLibrary.findOneById(knowledgeId)))
    const knowledgeItems = foundKnowledge.filter((knowledge): knowledge is KnowledgeType => knowledge !== undefined)
    this.validateNoneMissing(knowledgeIds, knowledgeItems)
    return knowledgeItems
  }

  private validateNoneMissing(knowledgeIds: string[], knowledgeItems: KnowledgeType[]): void {
    const foundIds = new Set(knowledgeItems.map((knowledge) => knowledge.id))
    const missingIds = knowledgeIds.filter((knowledgeId) => !foundIds.has(knowledgeId))
    if (missingIds.length === 0) return
    throw new DomainException('find-knowledge', 'knowledge not found', `knowledge not found: ${missingIds.join(', ')}`, ExceptionStatusEnum.NOT_FOUND)
  }
}
