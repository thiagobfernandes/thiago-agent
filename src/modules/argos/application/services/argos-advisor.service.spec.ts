import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { AdvisorDecisionEnum as Decision, type ArgosAdvisorAgent, type ArgosAdvisorOutputType } from '../../../agents/index.js'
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
