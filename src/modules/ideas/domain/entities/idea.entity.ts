import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'

export type IdeaPropsType = {
  id: string
  requesterId: string
  number: number
  title: string
  summary: string
  content: string
  createdAt: Date
  updatedAt: Date
}

export type CreateIdeaPropsType = Pick<IdeaPropsType, 'requesterId' | 'number' | 'title' | 'summary' | 'content'>

export type IdeaChangesType = Partial<Pick<IdeaPropsType, 'title' | 'summary'>>

// As mensagens de erro nunca levam o texto da ideia: ideias são dados pessoais.
export class IdeaEntity extends BaseEntity<IdeaPropsType> {
  private constructor(ideaProps: IdeaPropsType) {
    super(ideaProps)
  }

  static create(createIdeaProps: CreateIdeaPropsType): IdeaEntity {
    IdeaEntity.validateRequired('create-idea', {
      requesterId: createIdeaProps.requesterId,
      title: createIdeaProps.title,
      summary: createIdeaProps.summary,
      content: createIdeaProps.content,
    })
    IdeaEntity.validateNumber(createIdeaProps.number)
    const now = new Date()
    return new IdeaEntity({
      id: randomUUID(),
      requesterId: createIdeaProps.requesterId,
      number: createIdeaProps.number,
      title: createIdeaProps.title.trim(),
      summary: createIdeaProps.summary.trim(),
      content: createIdeaProps.content.trim(),
      createdAt: now,
      updatedAt: now,
    })
  }

  static restore(ideaProps: IdeaPropsType): IdeaEntity {
    return new IdeaEntity({ ...ideaProps })
  }

  get requesterId(): string {
    return this.props.requesterId
  }

  get number(): number {
    return this.props.number
  }

  get title(): string {
    return this.props.title
  }

  get summary(): string {
    return this.props.summary
  }

  get content(): string {
    return this.props.content
  }

  get updatedAt(): Date {
    return this.props.updatedAt
  }

  /** Acrescenta ao texto original (que continua a fonte da ideia) e, se vierem, troca título e resumo. */
  complement(text: string, ideaChanges: IdeaChangesType = {}): void {
    IdeaEntity.validateRequired('complement-idea', { text })
    const now = new Date()
    this.props.content = `${this.props.content}\n\n[Complemento em ${now.toISOString().slice(0, 10)}]\n${text.trim()}`
    this.props.title = ideaChanges.title?.trim() || this.props.title
    this.props.summary = ideaChanges.summary?.trim() || this.props.summary
    this.props.updatedAt = now
  }

  private static validateRequired(operation: string, fields: Record<string, string | undefined>): void {
    const emptyFields = Object.keys(fields).filter((field) => !fields[field]?.trim())
    if (emptyFields.length > 0) {
      throw new DomainException(operation, 'invalid idea', `${emptyFields.join(', ')} required`, ExceptionStatusEnum.BAD_REQUEST)
    }
  }

  private static validateNumber(number: number): void {
    if (!Number.isInteger(number) || number < 1) {
      throw new DomainException('create-idea', 'invalid idea', 'number must be a positive integer', ExceptionStatusEnum.BAD_REQUEST)
    }
  }
}
