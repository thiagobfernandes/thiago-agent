import { DemandMessageIntentEnum as Intent } from '../../domain/enums/demand-message-intent.enum.js'
import { classifyDemandMessage, findWithdrawnRepositories } from './demand-message.classifier.js'

describe('classifyDemandMessage', () => {
  it.each([
    ['Tá, mas cadê os detalhes das tarefas?', Intent.QUESTION],
    ['Me resume como ficou', Intent.QUESTION],
    ['E o prazo disso?', Intent.QUESTION],
    ['Pra constar: o cliente pediu até sexta', Intent.NOTE],
    ['Faz só a API', Intent.ADJUSTMENT],
    ['sim, mas inclua o status do Redis', Intent.ADJUSTMENT],
    ['Não altere o front', Intent.WITHDRAWAL],
    ['Outra demanda: implemente a paginação', Intent.NEW_REQUEST],
  ])('should read "%s" as %s', (text, intent) => {
    expect(classifyDemandMessage(text, false)).toBe(intent)
  })

  it('should treat a plain change request as a new demand unless it cites the demand code', () => {
    expect(classifyDemandMessage('Implemente a paginação na listagem', false)).toBe(Intent.NEW_REQUEST)
    expect(classifyDemandMessage('ORB-001 implemente a paginação na listagem', true)).toBe(Intent.ADJUSTMENT)
  })

  it('should read an analysis verb on a cited demand as a question about it', () => {
    expect(classifyDemandMessage('[ORB-001] verifique os próximos passos', true)).toBe(Intent.QUESTION)
  })

  it('should default to a read-only question when a cited demand gets no recognizable intent', () => {
    expect(classifyDemandMessage('ORB-001', true)).toBe(Intent.QUESTION)
  })
})

describe('findWithdrawnRepositories', () => {
  const repositories = ['orbita-api', 'orbita-front', 'orbita-docs']

  it('should match a repository by its full name or by the part that is not the project name', () => {
    expect(findWithdrawnRepositories('não altere o front', repositories, 'orbita')).toEqual(['orbita-front'])
    expect(findWithdrawnRepositories('não mexa na orbita-docs', repositories, 'orbita')).toEqual(['orbita-docs'])
  })

  it('should not match the project name alone nor a part inside another word', () => {
    expect(findWithdrawnRepositories('não altere nada da orbita', repositories, 'orbita')).toEqual([])
    expect(findWithdrawnRepositories('não altere o frontend antigo', repositories, 'orbita')).toEqual([])
  })
})
