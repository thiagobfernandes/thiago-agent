import type { OperationalQueryService } from '../../src/modules/conversations/application/services/operational-query.service.js'
import { createNousScenario } from './nous-scenario.harness.js'

function setup(answer: (command: { kind: string }) => Promise<string> = async ({ kind }) => 'oficial: ' + kind) {
  const operationalQueries = { answer: vi.fn(answer), buildTools: vi.fn(() => []) }
  return { operationalQueries, scenario: createNousScenario({ operationalQueries: operationalQueries as unknown as OperationalQueryService }) }
}

describe('operational queries', () => {
  it('answers the owner from the official record without calling James', async () => {
    const { scenario } = setup()
    expect((await scenario.send('agentes ativos')).reply).toBe('oficial: active_agents')
    expect(scenario.jamesInputs).toHaveLength(0)
  })

  it('never answers a guest and gives no diagnostic tool to that turn', async () => {
    const { scenario, operationalQueries } = setup()
    await scenario.sendAsGuest('consumo de hoje')
    expect(operationalQueries.answer).not.toHaveBeenCalled()
    expect(operationalQueries.buildTools).not.toHaveBeenCalled()
    expect(scenario.jamesInputs).toHaveLength(1)
  })

  it('admits it could not read the state instead of guessing', async () => {
    const { scenario } = setup(async () => Promise.reject(new Error('database down')))
    expect((await scenario.send('agentes ativos')).reply).toContain('não vou chutar')
    expect(scenario.jamesInputs).toHaveLength(0)
  })

  it('gives James the diagnostic tool limited to the scope of the turn', async () => {
    const { scenario, operationalQueries } = setup()
    await scenario.send('me conta como anda a vida')
    expect(operationalQueries.buildTools).toHaveBeenCalledWith(expect.any(Function))
  })
})
