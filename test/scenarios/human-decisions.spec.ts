import { ConversationIntentEnum } from '../../src/modules/agents/index.js'
import { HumanDecisionStatusEnum } from '../../src/modules/project-management/domain/enums/human-decision-status.enum.js'
import { ProjectTaskStatusEnum } from '../../src/modules/project-management/domain/enums/project-task-status.enum.js'
import { TaskStatusEnum } from '../../src/modules/tasks/index.js'
import { createNousScenario, james, type NousScenarioType } from './nous-scenario.harness.js'

const FORMAT_QUESTION = 'Qual formato usar? Opção A: manter o relatório atual. Opção B: registrar a decisão nova.'
const SCOPE_QUESTION = 'Onde registrar? Opção A: só no resumo. Opção B: também no documento de decisões.'

async function approveDemand(scenario: NousScenarioType, slug: string, objective: string) {
  await scenario.send('Planeje: ' + objective, james.plan(slug))
  const task = scenario.demands().at(-1)!
  await scenario.send('aprovo ' + task.code)
  return task
}

async function blockedScenario(question = FORMAT_QUESTION) {
  const scenario = createNousScenario()
  const task = await approveDemand(scenario, 'caderno', 'crie o filtro de notas')
  await scenario.askOwner(task, question)
  return { scenario, task }
}

describe('human decisions', () => {
  it('keeps two different A/B decisions of the same task apart, each resuming exactly once with the full history', async () => {
    const { scenario, task } = await blockedScenario()
    expect(scenario.humanDecisions()).toMatchObject([{ status: HumanDecisionStatusEnum.PENDING, questionVersion: 1, options: [{ key: 'A' }, { key: 'B' }] }])
    expect(task.status).toBe(ProjectTaskStatusEnum.BLOCKED)

    expect((await scenario.send('Opção B')).reply).toContain(task.code + ' destravada')
    expect(task.executionTaskIds).toHaveLength(2)
    const inputsBefore = scenario.jamesInputs.length

    await scenario.askOwner(task, SCOPE_QUESTION)
    scenario.restart()
    expect((await scenario.send('A')).reply).toContain(task.code + ' destravada')

    expect(scenario.jamesInputs).toHaveLength(inputsBefore)
    expect(task.executionTaskIds).toHaveLength(3)
    expect(scenario.humanDecisions()).toMatchObject([
      { question: FORMAT_QUESTION, response: 'Opção B', resumedExecutionTaskId: task.executionTaskIds[1] },
      { question: SCOPE_QUESTION, response: 'A', resumedExecutionTaskId: task.executionTaskIds[2] },
    ])
    expect(scenario.jobs.at(-1)!.request).toContain(FORMAT_QUESTION + '\nResposta do proprietário: Opção B')
    expect(scenario.jobs.at(-1)!.request).toContain(SCOPE_QUESTION + '\nResposta do proprietário: A')
  })

  it('never runs twice for a redelivered or repeated answer', async () => {
    const { scenario, task } = await blockedScenario()
    await scenario.send('Opção B', james.reply(), 'message-1')
    await scenario.send('Opção B', james.reply(), 'message-1')
    await scenario.send('responde ' + task.code + ': Opção B')
    expect(task.executionTaskIds).toHaveLength(2)
  })

  it('answers one pending question even when two concurrent answers arrive', async () => {
    const { scenario, task } = await blockedScenario()
    await Promise.all([scenario.send('responde ' + task.code + ': Opção A'), scenario.send('responde ' + task.code + ': Opção B')])
    expect(task.executionTaskIds).toHaveLength(2)
    expect(scenario.humanDecisions()).toHaveLength(1)
  })

  it('does not pick an alternative for the owner nor accept one that was not offered', async () => {
    const { scenario, task } = await blockedScenario()
    expect((await scenario.send('sim')).reply).toContain('mais de uma alternativa')
    expect((await scenario.send('Aprovo ' + task.code)).reply).toContain('mais de uma alternativa')
    expect((await scenario.send('responde ' + task.code + ': Opção D')).reply).toContain('não existe')
    expect(task.status).toBe(ProjectTaskStatusEnum.BLOCKED)
    expect(scenario.humanDecisions()[0].status).toBe(HumanDecisionStatusEnum.PENDING)
  })

  it('accepts a plain "pode prosseguir" for a yes/no question that is on screen', async () => {
    const { scenario, task } = await blockedScenario('Posso alterar somente o item 9?')
    expect((await scenario.send('Sim, pode prosseguir')).reply).toContain(task.code + ' destravada')
  })

  it('asks which question is meant when two tasks wait, and the quoted message settles it', async () => {
    const { scenario, task: notesTask } = await blockedScenario()
    const reportTask = await approveDemand(scenario, 'orbita', 'crie o filtro de distância')
    await scenario.askOwner(reportTask, SCOPE_QUESTION)

    const reply = (await scenario.send('Opção B')).reply
    expect(reply).toContain(notesTask.code)
    expect(reply).toContain(reportTask.code)
    expect([notesTask.status, reportTask.status]).toEqual([ProjectTaskStatusEnum.BLOCKED, ProjectTaskStatusEnum.BLOCKED])

    await scenario.send('Altere somente o item 9', james.reply(), 'quoted-1', { quotedText: `[${notesTask.code}] Parei:\n- ${FORMAT_QUESTION}` })
    expect(notesTask.executionTaskIds).toHaveLength(2)
    expect(reportTask.status).toBe(ProjectTaskStatusEnum.BLOCKED)
    expect(scenario.humanDecisions()[0].response).toBe('Altere somente o item 9')
  })

  it('refuses an answer sent before the current question or quoting an older one', async () => {
    const { scenario, task } = await blockedScenario()
    await scenario.send('Opção B')
    await scenario.askOwner(task, SCOPE_QUESTION)

    const old = await scenario.send('responde ' + task.code + ': Opção A', james.reply(), 'old-1', { sentAt: new Date(Date.now() - 60_000) })
    expect(old.reply).toContain('anterior à pergunta atual')
    const quoted = await scenario.send('Opção A', james.reply(), 'old-2', { quotedText: `[${task.code}] Parei:\n- ${FORMAT_QUESTION}` })
    expect(quoted.reply).toContain('pergunta antiga')
    expect(task.executionTaskIds).toHaveLength(2)
  })

  it('ignores answers from anyone who is not the owner', async () => {
    const { scenario, task } = await blockedScenario()
    await scenario.sendAsGuest('Opção B')
    await scenario.sendAsGuest('responde ' + task.code + ': Opção B')
    expect(task.status).toBe(ProjectTaskStatusEnum.BLOCKED)
    expect(scenario.humanDecisions()[0].status).toBe(HumanDecisionStatusEnum.PENDING)
  })

  it('keeps the owner words when James recognizes a free-form answer, with or without the code', async () => {
    const { scenario, task } = await blockedScenario()
    const answer = 'Quero as duas coisas, mas o relatório antigo fica só como anexo no fim do documento novo'
    await scenario.send(answer, james.intent({ intent: ConversationIntentEnum.ANSWER, note: 'as duas coisas' }))
    expect(scenario.humanDecisions()[0].response).toBe(answer)
    expect(task.executionTaskIds).toHaveLength(2)
  })

  it('adds a late complement to the execution that has not started instead of creating another', async () => {
    const { scenario, task } = await blockedScenario()
    await scenario.send('Opção B')
    scenario.executionStates.set(task.executionTaskIds[1], { status: TaskStatusEnum.QUEUED })
    expect((await scenario.send('responde ' + task.code + ': e use a data de hoje')).reply).toContain('Somei à decisão')
    expect(task.executionTaskIds).toHaveLength(2)
    expect(scenario.humanDecisions().map((decision) => decision.response)).toEqual(['Opção B', 'e use a data de hoje'])
  })

  it('leaves "sim" for the plan waiting on screen, not for a blocked task', async () => {
    const { scenario, task } = await blockedScenario('Posso apagar o rascunho?')
    await scenario.send('Planeje: crie a busca de notas', james.plan('caderno'))
    const plan = scenario.demands().at(-1)!
    await scenario.send('sim', james.approve())
    expect(plan.status).not.toBe(ProjectTaskStatusEnum.AWAITING_APPROVAL)
    expect(task.status).toBe(ProjectTaskStatusEnum.BLOCKED)
  })
})
