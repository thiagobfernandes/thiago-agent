import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import type { ArgosAdviceMemoryType } from '../../domain/types/argos-advice-memory.type.js'

@Entity('argos_advice_memory')
@Index('idx_argos_advice_memory_project_id_question_hash_created_at', ['projectId', 'questionHash', 'createdAt'])
export class ArgosAdviceMemoryOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'uuid', name: 'project_id' })
  projectId: string

  @Column({ type: 'text', name: 'question_hash' })
  questionHash: string

  @Column({ type: 'text', name: 'question' })
  question: string

  @Column({ type: 'text', name: 'answer' })
  answer: string

  @Column({ type: 'jsonb', name: 'evidence', default: () => "'[]'" })
  evidence: string[]

  @Column({ type: 'text', name: 'source' })
  source: ArgosAdviceMemoryType['source']

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  static fromModel(argosAdviceMemory: ArgosAdviceMemoryType): ArgosAdviceMemoryOrmEntity {
    const argosAdviceMemoryOrmEntity = new ArgosAdviceMemoryOrmEntity()
    argosAdviceMemoryOrmEntity.id = argosAdviceMemory.id
    argosAdviceMemoryOrmEntity.projectId = argosAdviceMemory.projectId
    argosAdviceMemoryOrmEntity.questionHash = argosAdviceMemory.questionHash
    argosAdviceMemoryOrmEntity.question = argosAdviceMemory.question
    argosAdviceMemoryOrmEntity.answer = argosAdviceMemory.answer
    argosAdviceMemoryOrmEntity.evidence = argosAdviceMemory.evidence
    argosAdviceMemoryOrmEntity.source = argosAdviceMemory.source
    argosAdviceMemoryOrmEntity.createdAt = argosAdviceMemory.createdAt
    return argosAdviceMemoryOrmEntity
  }

  toModel(): ArgosAdviceMemoryType {
    return {
      id: this.id,
      projectId: this.projectId,
      questionHash: this.questionHash,
      question: this.question,
      answer: this.answer,
      evidence: this.evidence,
      source: this.source,
      createdAt: this.createdAt,
    }
  }
}
