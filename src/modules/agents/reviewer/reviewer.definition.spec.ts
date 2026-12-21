import { ReviewerDefinition } from './reviewer.definition.js'

describe('ReviewerDefinition', () => {
  it('should allow only read-only git commands when declaring Bash rules', () => {
    const gitRules = ReviewerDefinition.allowedTools.filter((rule) => rule.startsWith('Bash(git'))

    expect(gitRules).toEqual(['Bash(git diff:*)', 'Bash(git status:*)', 'Bash(git log:*)'])
  })

  it('should not allow writing git commands or unscoped Bash when declaring tools', () => {
    const allowedTools = ReviewerDefinition.allowedTools

    expect(allowedTools).not.toContain('Bash')
    expect(allowedTools.filter((rule) => /\b(?:commit|push|reset|checkout|stash)\b|Bash\(git:\*\)/.test(rule))).toEqual([])
  })

  it('should tell the reviewer to start from git diff and fall back to the changed files when git is unavailable', () => {
    const systemPrompt = ReviewerDefinition.systemPrompt

    expect(systemPrompt).toContain('git diff')
    expect(systemPrompt).toMatch(/não for um repositório git[^\n]*lista de arquivos alterados/)
  })
})
