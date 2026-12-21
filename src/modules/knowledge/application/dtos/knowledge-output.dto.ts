import { KnowledgeType } from '../../domain/types/knowledge.type.js'

export class KnowledgeOutputDTO {
  id!: string
  content!: string

  static fromKnowledge(knowledge: KnowledgeType): KnowledgeOutputDTO {
    const knowledgeOutputDTO = new KnowledgeOutputDTO()
    knowledgeOutputDTO.id = knowledge.id
    knowledgeOutputDTO.content = knowledge.content
    return knowledgeOutputDTO
  }
}
