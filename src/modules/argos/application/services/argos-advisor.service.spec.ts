import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { AdvisorDecisionEnum as Decision, type ArgosAdvisorAgent, type ArgosAdvisorOutputType } from '../../../agents/index.js'
import { ArgosAdviceMemoryInMemoryRepository } from '../../infrastructure/persistence/argos-advice-memory.in-memory.repository.js'
import { ArgosAdvisorService } from './argos-advisor.service.js'

const workspacePath = mkdtempSync(path.join(tmpdir(), 'argos-advisor-'))
writeFileSync(path.join(workspacePath, 'queue.ts'), '')

type AnswerType = ArgosAdvisorOutputType['answers'][number]

async function advise(question: string, answer: Partial<AnswerType>, enabled = 'true') {
  vi.stubEnv('ARGOS_ADVISOR_ENABLED', enabled)
  const advisorAnswer: AnswerType = {
    questionNumber: 1,
    decision: Decision.ANSWERED,
    answer: 'Fila A.',
    evidence: ['queue.ts:1-3'],
    confidence: 'high',
    ...answer,
  }
  const execute = vi.fn(async () => ({ output: { answers: [advisorAnswer] }, costUsd: 0.1 }))
  const argosAdvisorService = new ArgosAdvisorService({ execute } as unknown as ArgosAdvisorAgent)
  const input = { taskId: 't1', workspacePath, readablePaths: [], request: 'r', planSummary: 'p', askedBy: 'developer', questions: [question] }
  return { execute, advice: await argosAdvisorService.advise(input) }
}

describe('ArgosAdvisorService', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('should resolve a technical question when the evidence exists', async () => {
    const { advice } = await advise('Uso a fila A ou B?', {})

    expect(advice).toMatchObject({ resolved: [{ question: 'Uso a fila A ou B?', answer: 'Fila A.' }], pending: [] })
  })

  it.each([
    ['the cited file does not exist', { evidence: ['nao-existe.ts'] }],
    ['the evidence is outside the readable folders', { evidence: ['/etc/hostname'] }],
    ['the confidence is low', { confidence: 'low' as const }],
  ])('should leave the question to the owner without the claim when %s', async (_reason, answer) => {
    expect((await advise('Uso a fila A ou B?', answer)).advice).toMatchObject({ resolved: [], pending: ['Uso a fila A ou B?'] })
  })

  it.each(['Posso fazer o push?', 'Você autoriza ler o outro repositório?', 'Posso instalar o whisper?', 'Qual o limite de custo?'])(
    'should always leave an owner matter to the owner: %s',
    async (question) => {
      const { advice } = await advise(question, {})

      expect(advice?.resolved).toEqual([])
      expect(advice?.pending[0]).toContain(question)
    },
  )

  it('should ask only the remaining part when the answer is partial', async () => {
    const { advice } = await advise('Fila A ou B? E qual regra de negócio vale?', { decision: Decision.PARTIAL, remaining: 'Qual regra de negócio vale?' })

    expect(advice?.pending).toEqual(['Qual regra de negócio vale?\n(O Argos apurou: Fila A.)'])
  })

  it('should not run when it is disabled', async () => {
    const { execute, advice } = await advise('Uso a fila A ou B?', {}, 'false')

    expect(advice).toBeUndefined()
    expect(execute).not.toHaveBeenCalled()
  })
})

describe('ArgosAdvisorService without model', () => {
  const projectPath = mkdtempSync(path.join(tmpdir(), 'argos-deterministic-'))
  writeFileSync(path.join(projectPath, 'package.json'), JSON.stringify({ scripts: { test: 'vitest run', lint: 'oxlint' } }, null, 2))
  writeFileSync(path.join(projectPath, 'queue.ts'), '')

  beforeEach(() => {
    vi.stubEnv('ARGOS_ADVISOR_ENABLED', 'true')
    vi.stubEnv('ARGOS_ADVISOR_DETERMINISTIC', 'true')
  })
  afterEach(() => vi.unstubAllEnvs())

  function build(memory = new ArgosAdviceMemoryInMemoryRepository()) {
    const execute = vi.fn(async () => ({
      output: { answers: [{ questionNumber: 1, decision: Decision.ANSWERED, answer: 'Fila A.', evidence: ['queue.ts:1'], confidence: 'high' as const }] },
      costUsd: 0.1,
    }))
    const argosAdvisorService = new ArgosAdvisorService({ execute } as unknown as ArgosAdvisorAgent, memory)
    const ask = (question: string) =>
      CorrelationContext.run({ projectId: '00000000-0000-0000-0000-000000000001' }, () =>
        argosAdvisorService.advise({
          taskId: 't1',
          workspacePath: projectPath,
          readablePaths: [],
          request: 'r',
          planSummary: 'p',
          askedBy: 'developer',
          questions: [question],
        }),
      )
    return { execute, memory, ask }
  }

  it('should answer a script question from package.json without calling the model', async () => {
    const { execute, ask } = build()

    const advice = await ask('Qual o comando para rodar os testes?')

    expect(execute).not.toHaveBeenCalled()
    expect(advice).toMatchObject({ costUsd: 0, resolved: [{ evidence: ['package.json:3'] }] })
    expect(advice?.resolved[0].answer).toContain('npm test')
  })

  it('should send an owner matter to the owner without calling the model', async () => {
    const { execute, ask } = build()

    const advice = await ask('Posso fazer o deploy?')

    expect(execute).not.toHaveBeenCalled()
    expect(advice).toMatchObject({ resolved: [], pending: ['Posso fazer o deploy?'] })
  })

  it('should repeat a remembered answer of the same project when the question repeats', async () => {
    const { execute, memory, ask } = build()

    await ask('Uso a fila A ou B?')
    const repeated = await ask('uso a  fila A ou B')

    expect(execute).toHaveBeenCalledTimes(1)
    expect(memory.rows).toHaveLength(1)
    expect(repeated).toMatchObject({ costUsd: 0, resolved: [{ answer: 'Fila A.' }] })
  })

  it('should send the rule hints to the model when the question is new', async () => {
    writeFileSync(path.join(projectPath, 'CLAUDE.md'), '# Regras\nA fila padrão é a fila A.\n')
    const { execute, ask } = build()

    await ask('Qual fila devo usar?')

    expect((execute.mock.calls[0] as unknown[])[0]).toMatchObject({ hints: ['CLAUDE.md:2: A fila padrão é a fila A.'] })
  })
})
