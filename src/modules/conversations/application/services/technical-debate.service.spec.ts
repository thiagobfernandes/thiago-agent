import { DebatePerspectiveEnum } from '../../../agents/index.js'
import { TechnicalDebateService } from './technical-debate.service.js'

const opinion = { position: 'RabbitMQ', arguments: [], risks: [], conditions: [], confidence: 'medium' }
const synthesis = {
  recommendation: 'RabbitMQ',
  consensus: false,
  assumptions: [],
  divergences: ['Developer prefere Kafka'],
  alternatives: [],
  nextStep: 'medir',
}
const brief = { problem: 'Kafka ou RabbitMQ?' }

function buildService(opinionResults: (() => Promise<unknown>)[]) {
  const opinionAgent = { execute: vi.fn(async () => (opinionResults.shift() ?? (async () => ({ output: opinion, costUsd: 0.1 })))()) }
  const synthesisAgent = { execute: vi.fn(async () => ({ output: synthesis, costUsd: 0.1 })) }
  return { service: new TechnicalDebateService(opinionAgent as never, synthesisAgent as never), opinionAgent, synthesisAgent }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('TechnicalDebateService', () => {
  it('should stay disabled by default', () => {
    expect(buildService([]).service.isEnabled()).toBe(false)
  })

  it('should collect three independent positions in sequence and synthesize once', async () => {
    const { service, opinionAgent, synthesisAgent } = buildService([])

    const technicalDebateResult = await service.debate(brief)

    expect(opinionAgent.execute).toHaveBeenCalledTimes(3)
    expect(synthesisAgent.execute.mock.calls[0]).toEqual([
      expect.objectContaining({
        opinions: [
          expect.objectContaining({ perspective: 'architecture' }),
          expect.objectContaining({ perspective: 'implementation' }),
          expect.objectContaining({ perspective: 'risk' }),
        ],
        missingPerspectives: [],
      }),
    ])
    expect(technicalDebateResult).toMatchObject({ synthesis, missingPerspectives: [], calls: 4 })
    expect(technicalDebateResult.costUsd).toBeCloseTo(0.4)
  })

  it('should mark the analysis partial when one participant fails', async () => {
    const { service, synthesisAgent } = buildService([
      async () => ({ output: opinion, costUsd: 0.1 }),
      async () => ({ output: opinion, costUsd: 0.1 }),
      async () => Promise.reject(Error('fora')),
    ])

    const technicalDebateResult = await service.debate(brief)

    expect(technicalDebateResult.missingPerspectives).toEqual([DebatePerspectiveEnum.RISK])
    expect(synthesisAgent.execute).toHaveBeenCalledWith(expect.objectContaining({ missingPerspectives: [DebatePerspectiveEnum.RISK] }))
  })

  it('should not synthesize with fewer than two positions', async () => {
    const failing = async () => Promise.reject(Error('fora'))
    const { service, synthesisAgent } = buildService([failing, failing])

    const technicalDebateResult = await service.debate(brief)

    expect(technicalDebateResult.synthesis).toBeUndefined()
    expect(synthesisAgent.execute).not.toHaveBeenCalled()
  })

  it('should stop calling participants once the cost ceiling is reached', async () => {
    vi.stubEnv('AGENT_DEBATE_MAX_COST_USD', '0.5')
    const { service, opinionAgent, synthesisAgent } = buildService([async () => ({ output: opinion, costUsd: 0.6 })])

    const technicalDebateResult = await service.debate(brief)

    expect(opinionAgent.execute).toHaveBeenCalledTimes(1)
    expect(synthesisAgent.execute).not.toHaveBeenCalled()
    expect(technicalDebateResult.missingPerspectives).toEqual([DebatePerspectiveEnum.IMPLEMENTATION, DebatePerspectiveEnum.RISK])
  })

  it('should stop waiting for a participant that exceeds the remaining time', async () => {
    vi.stubEnv('AGENT_DEBATE_TIMEOUT_MS', '20')
    const { service, synthesisAgent } = buildService([() => new Promise(() => {})])

    const technicalDebateResult = await service.debate(brief)

    expect(technicalDebateResult.synthesis).toBeUndefined()
    expect(technicalDebateResult.missingPerspectives).toContain(DebatePerspectiveEnum.ARCHITECTURE)
    expect(synthesisAgent.execute).not.toHaveBeenCalled()
  })
})
