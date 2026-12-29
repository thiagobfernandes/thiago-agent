import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { IdeaEntity } from '../../domain/entities/idea.entity.js'

// RAG futuro: os embeddings vão numa tabela à parte (idea_embeddings.idea_id → ideas.id), gerados a partir de content,
// sem alterar esta tabela nem migrar dados.
@Entity('ideas')
@Index('uq_ideas_requester_id_number', ['requesterId', 'number'], { unique: true })
@Index('idx_ideas_requester_id_created_at', ['requesterId', 'createdAt'])
export class IdeaOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'text', name: 'requester_id' })
  requesterId: string

  @Column({ type: 'int', name: 'number' })
  number: number

  @Column({ type: 'text', name: 'title' })
  title: string

  @Column({ type: 'text', name: 'summary' })
  summary: string

  @Column({ type: 'text', name: 'content' })
  content: string

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date

  static fromModel(ideaEntity: IdeaEntity): IdeaOrmEntity {
    const ideaProps = ideaEntity.toProps()
    const ideaOrmEntity = new IdeaOrmEntity()
    ideaOrmEntity.id = ideaProps.id
    ideaOrmEntity.requesterId = ideaProps.requesterId
    ideaOrmEntity.number = ideaProps.number
    ideaOrmEntity.title = ideaProps.title
    ideaOrmEntity.summary = ideaProps.summary
    ideaOrmEntity.content = ideaProps.content
    ideaOrmEntity.createdAt = ideaProps.createdAt
    ideaOrmEntity.updatedAt = ideaProps.updatedAt
    return ideaOrmEntity
  }

  toModel(): IdeaEntity {
    return IdeaEntity.restore({
      id: this.id,
      requesterId: this.requesterId,
      number: this.number,
      title: this.title,
      summary: this.summary,
      content: this.content,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    })
  }
}
