import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { IdeaEntity } from './idea.entity.js'

const createIdeaProps = {
  requesterId: 'owner',
  number: 3,
  title: 'App de receitas',
  summary: 'Um app que sugere receitas.',
  content: 'Quero um app de receitas',
}

describe('IdeaEntity', () => {
  it('should keep the number, title, summary and original content when created', () => {
    const ideaEntity = IdeaEntity.create(createIdeaProps)

    expect(ideaEntity.toProps()).toMatchObject({ requesterId: 'owner', number: 3, title: 'App de receitas', content: 'Quero um app de receitas' })
    expect(ideaEntity.updatedAt).toEqual(ideaEntity.createdAt)
  })

  it('should reject when the content is empty', () => {
    expect(() => IdeaEntity.create({ ...createIdeaProps, content: '   ' })).toThrow(DomainException)
  })

  it('should reject when the number is not a positive integer', () => {
    expect(() => IdeaEntity.create({ ...createIdeaProps, number: 0 })).toThrow(DomainException)
  })

  it('should append the text to the content and refresh updatedAt when complemented', () => {
    const ideaEntity = IdeaEntity.restore({ ...IdeaEntity.create(createIdeaProps).toProps(), updatedAt: new Date('2026-01-01T12:00:00Z') })

    ideaEntity.complement('com lista de compras', { title: 'App de receitas e compras' })

    expect(ideaEntity.content).toMatch(/^Quero um app de receitas\n\n\[Complemento em \d{4}-\d{2}-\d{2}\]\ncom lista de compras$/)
    expect(ideaEntity.title).toBe('App de receitas e compras')
    expect(ideaEntity.summary).toBe('Um app que sugere receitas.')
    expect(ideaEntity.updatedAt.getTime()).toBeGreaterThan(new Date('2026-01-01T12:00:00Z').getTime())
  })

  it('should reject and keep the content when the complement text is empty', () => {
    const ideaEntity = IdeaEntity.create(createIdeaProps)

    expect(() => ideaEntity.complement('  ')).toThrow(DomainException)
    expect(ideaEntity.content).toBe('Quero um app de receitas')
  })
})
