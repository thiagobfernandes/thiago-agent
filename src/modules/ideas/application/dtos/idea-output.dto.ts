import { IdeaEntity } from '../../domain/entities/idea.entity.js'

export class IdeaOutputDTO {
  id!: string
  number!: number
  title!: string
  summary!: string
  createdAt!: Date
  updatedAt!: Date

  static fromEntity(ideaEntity: IdeaEntity): IdeaOutputDTO {
    const ideaOutputDTO = new IdeaOutputDTO()
    ideaOutputDTO.id = ideaEntity.id
    ideaOutputDTO.number = ideaEntity.number
    ideaOutputDTO.title = ideaEntity.title
    ideaOutputDTO.summary = ideaEntity.summary
    ideaOutputDTO.createdAt = ideaEntity.createdAt
    ideaOutputDTO.updatedAt = ideaEntity.updatedAt
    return ideaOutputDTO
  }
}
