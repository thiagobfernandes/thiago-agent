import { KnowledgeType } from '../types/knowledge.type.js'

export abstract class KnowledgeLibraryPort {
  abstract findOneById(knowledgeId: string): Promise<KnowledgeType | undefined>
}
