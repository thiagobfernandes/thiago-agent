import { ConversationIntentEnum } from '../../src/modules/agents/index.js'
import { buildPlannedTask, createNousScenario, james } from './nous-scenario.harness.js'

describe('subtask status', () => {
  it('answers about the subtask that was asked, naming its demand', async () => {
    const scenario = createNousScenario({
      plannedTasks: [buildPlannedTask({ ref: 'principal' }), buildPlannedTask({ ref: 'segunda', title: 'Registrar decisões', parentRef: 'principal' })],
    })
    await scenario.send('Planeje: crie o filtro de notas', james.plan('caderno'))
    const root = scenario.demands()[0]
    await scenario.send('aprovo ' + root.code)
    const { reply } = await scenario.send(
      'como está a CAD-002?',
      james.intent({ intent: ConversationIntentEnum.STATUS, projectSlug: 'caderno', demandCode: 'CAD-002' }),
    )
    expect(reply).toContain('CAD-002')
    expect(reply).toContain('É parte da ' + root.code)
  })
})
