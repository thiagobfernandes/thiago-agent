import { FindProfileEntriesUseCase, FindProfileSummaryUseCase } from '../../profile/index.js'
import { PersonalProfileTools, PROFILE_READ_TOOL_NAME, PROFILE_SUMMARY_TOOL_NAME } from './personal-profile.tools.js'

const ENTRY = {
  id: 'A01',
  title: 'Título',
  chapter: 'Direção',
  kind: 'recomendação',
  status: 'proposta_sem_registro_de_execucao',
  question: 'Por que?',
  text: 'Texto sintético',
  version: 'v1',
  baseDate: '2030-01-01',
  weeks: ['S01'],
  relatedQueries: [],
  sources: [],
}

function buildTools(entries = [ENTRY]) {
  const findProfileSummary = { execute: vi.fn(async () => ({ versions: ['v1'], baseDates: ['2030-01-01'], items: entries })) }
  const findProfileEntries = { execute: vi.fn(async () => entries) }
  const [summaryTool, readTool] = new PersonalProfileTools(
    findProfileSummary as unknown as FindProfileSummaryUseCase,
    findProfileEntries as unknown as FindProfileEntriesUseCase,
  ).build()
  return { summaryTool, readTool, findProfileEntries }
}

describe('PersonalProfileTools', () => {
  it('should expose the summary and the read tool, with the status warning so a proposal is not taken as done', async () => {
    const { summaryTool, readTool, findProfileEntries } = buildTools()

    expect([summaryTool.name, readTool.name]).toEqual([PROFILE_SUMMARY_TOOL_NAME, PROFILE_READ_TOOL_NAME])
    expect(await summaryTool.handle({})).toMatchObject({ aviso: expect.stringContaining('não são realização'), dataBase: ['2030-01-01'] })
    expect(await readTool.handle({ ids: ['A01'] })).toMatchObject({
      blocos: [{ id: 'A01', status: 'proposta_sem_registro_de_execucao', progresso_confirmado: null }],
    })
    expect(findProfileEntries.execute).toHaveBeenCalledWith({ ids: ['A01'], chapter: undefined })
  })

  it('should say there is no plan instead of returning an empty list', async () => {
    const { summaryTool, readTool } = buildTools([])

    expect(await summaryTool.handle({})).toContain('Nenhum plano pessoal')
    expect(await readTool.handle({ ids: ['Z99'] })).toContain('Nenhum bloco')
  })
})
