import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ProfileJsonlSourceAdapter } from './profile-jsonl.source.adapter.js'

const VALID_LINE = {
  id: 'X01',
  versao: '2030-01-01.v1',
  data_base: '2030-01-01',
  capitulo: 'Direção',
  titulo: 'Por que estudar',
  tipo: 'intenção pessoal',
  status: 'intencao_declarada',
  pergunta: 'Por que?',
  texto: 'Quero aprender sistemas distribuídos.',
  semanas: ['S01'],
  consultas_relacionadas: ['motivação'],
  fontes: [{ id: 1, name: 'Fonte sintética', url: 'https://example.com' }],
  progresso_confirmado: null,
  indexar: true,
}

describe('ProfileJsonlSourceAdapter', () => {
  let profileDirectory: string

  beforeEach(async () => {
    profileDirectory = await mkdtemp(path.join(tmpdir(), 'profile-'))
    vi.stubEnv('PROFILE_PATH', profileDirectory)
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(profileDirectory, { recursive: true, force: true })
  })

  it('should read every jsonl in the folder, skipping invalid lines and blocks marked not to index', async () => {
    const lines = [
      JSON.stringify(VALID_LINE),
      '{ quebrado',
      JSON.stringify({ ...VALID_LINE, id: 'X02', texto: '' }),
      JSON.stringify({ ...VALID_LINE, id: 'X03', indexar: false }),
      '',
    ]
    await writeFile(path.join(profileDirectory, 'plano.jsonl'), lines.join('\n'))
    await writeFile(path.join(profileDirectory, 'notas.txt'), 'ignorado')

    const profileEntries = await new ProfileJsonlSourceAdapter().findAll()

    expect(profileEntries).toEqual([
      {
        id: 'X01',
        title: 'Por que estudar',
        chapter: 'Direção',
        kind: 'intenção pessoal',
        status: 'intencao_declarada',
        question: 'Por que?',
        text: 'Quero aprender sistemas distribuídos.',
        version: '2030-01-01.v1',
        baseDate: '2030-01-01',
        weeks: ['S01'],
        relatedQueries: ['motivação'],
        sources: [{ name: 'Fonte sintética', url: 'https://example.com' }],
        confirmedProgress: undefined,
      },
    ])
  })

  it('should return an empty profile when the folder does not exist', async () => {
    vi.stubEnv('PROFILE_PATH', path.join(profileDirectory, 'nao-existe'))

    expect(await new ProfileJsonlSourceAdapter().findAll()).toEqual([])
  })
})
