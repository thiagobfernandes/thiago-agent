import { buildSystemPromptOption, DEFAULT_CLAUDE_CODE_PROMPT_ROLES } from './claude-code-prompt.js'

describe('buildSystemPromptOption', () => {
  it.each(['supervisor', 'developer', 'reviewer', 'documentation'])('should keep the Claude Code prompt and append the rules for %s', (role) => {
    expect(buildSystemPromptOption({ role, prompt: 'regras', roles: DEFAULT_CLAUDE_CODE_PROMPT_ROLES })).toEqual({
      type: 'preset',
      preset: 'claude_code',
      append: 'regras',
    })
  })

  it.each(['conversational', 'project_manager', 'finalizer'])('should use only the own prompt for %s', (role) => {
    expect(buildSystemPromptOption({ role, prompt: 'regras', roles: DEFAULT_CLAUDE_CODE_PROMPT_ROLES })).toBe('regras')
  })

  it('should use only the own prompt when the profile runs on the economy model', () => {
    expect(buildSystemPromptOption({ role: 'developer', prompt: 'regras', economyModel: true, roles: DEFAULT_CLAUDE_CODE_PROMPT_ROLES })).toBe('regras')
  })

  it('should use only the own prompt for every role when the list is empty', () => {
    expect(buildSystemPromptOption({ role: 'developer', prompt: 'regras', roles: '' })).toBe('regras')
  })
})
