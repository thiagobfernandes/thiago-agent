import { parseOperationalCommand } from './operational-command.parser.js'

describe('parseOperationalCommand', () => {
  it.each([
    ['Mostrar diagnóstico da ORB-045', { kind: 'task_diagnosis', code: 'ORB-045' }],
    ['Por que essa tarefa está demorando?', { kind: 'task_diagnosis', code: undefined }],
    ['por que a ORB-045 está parada?', { kind: 'task_diagnosis', code: 'ORB-045' }],
    ['agentes ativos', { kind: 'active_agents' }],
    ['Mostrar decisões pendentes', { kind: 'pending_decisions' }],
    ['tarefas sem progresso', { kind: 'without_progress' }],
    ['consumo de hoje', { kind: 'consumption', days: 1, dimension: undefined }],
    ['consumo da semana por modelo', { kind: 'consumption', days: 7, dimension: 'model' }],
    ['quanto custou a ORB-045?', { kind: 'consumption', code: 'ORB-045', days: 0 }],
    ['últimas intervenções do Argos', { kind: 'argos_reviews' }],
    ['O que você resolveu sem minha intervenção?', { kind: 'autonomous_actions' }],
    ['Mostrar relatório da madrugada', { kind: 'night_report' }],
  ])('understands "%s"', (text, expected) => {
    expect(parseOperationalCommand(text)).toEqual(expected)
  })

  it.each([
    'crie uma tela de diagnóstico da ORB-045',
    'qual o consumo de memória do servidor?',
    'aprovo ORB-045',
    'responde ORB-045: Opção B',
    'por que o céu é azul?',
    'implemente o relatório da madrugada',
    'me explica o que é um agente',
  ])('leaves "%s" to the normal flow', (text) => {
    expect(parseOperationalCommand(text)).toBeUndefined()
  })
})
