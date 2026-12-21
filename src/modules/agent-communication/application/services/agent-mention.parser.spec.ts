import { parseAgentMention } from './agent-mention.parser.js'

describe('parseAgentMention', () => {
  it('should route a bot mention with an agent name to that agent', () => {
    expect(parseAgentMention('<@U0BOT> @Developer qual é o progresso da CTX-042?', false)).toEqual({
      targetAgentId: 'developer',
      text: 'qual é o progresso da CTX-042?',
    })
  })

  it('should send a bot mention without an agent name to Atlas', () => {
    expect(parseAgentMention('<@U0BOT> quais tarefas estão bloqueadas?', false)).toEqual({
      targetAgentId: 'project_manager',
      text: 'quais tarefas estão bloqueadas?',
    })
  })

  it('should ignore plain channel messages that do not start with an agent name', () => {
    expect(parseAgentMention('bom dia pessoal', true)).toBeUndefined()
    expect(parseAgentMention('@Atlas como está o Orbita?', true)).toEqual({ targetAgentId: 'project_manager', text: 'como está o Orbita?' })
  })

  it('should ignore a mention without a question', () => {
    expect(parseAgentMention('<@U0BOT> @Atlas', false)).toBeUndefined()
  })
})
