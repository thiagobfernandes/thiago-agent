import { interpretPermissionAnswer, interpretQuestionAnswer } from './dev-session-answer.interpreter.js'

const question = { question: 'Qual?', options: [{ label: 'Redis' }, { label: 'Postgres' }], multiSelect: false }

describe('interpretQuestionAnswer', () => {
  it.each([
    ['2', false, 'Postgres'],
    ['opção 1', false, 'Redis'],
    ['1, 2', true, 'Redis, Postgres'],
    ['1 e 2', true, 'Redis, Postgres'],
    ['1, 2', false, '1, 2'],
    ['7', false, '7'],
    ['usa os 2 juntos', false, 'usa os 2 juntos'],
  ])('should read "%s" (multi=%s) as "%s"', (text, multiSelect, expected) => {
    expect(interpretQuestionAnswer({ ...question, multiSelect }, text)).toBe(expected)
  })
})

describe('interpretPermissionAnswer', () => {
  it.each(['sim', 'Pode!', 'ok', 'manda bala', '👍'])('should allow on "%s"', (text) => {
    expect(interpretPermissionAnswer(text)).toEqual({ allowed: true })
  })

  it.each(['não', 'sim, mas não faça push', 'pode não', 'espera'])('should deny on "%s" and pass the words along', (text) => {
    expect(interpretPermissionAnswer(text)).toEqual({ allowed: false, message: expect.stringContaining(text) })
  })
})
