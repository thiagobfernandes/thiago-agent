import { splitMessage } from './dev-session-message.builder.js'

describe('splitMessage', () => {
  it('should keep every line and close a code block cut in the middle', () => {
    const lines = Array.from({ length: 40 }, (_, index) => `linha ${index}`)
    const parts = splitMessage('```\n' + lines.join('\n') + '\n```', 100)

    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect((part.match(/```/g) ?? []).length % 2).toBe(0)
    for (const line of lines) expect(parts.join('\n').split('\n')).toContain(line)
  })

  it('should cut a single huge line instead of looping', () => {
    expect(splitMessage('x'.repeat(250), 100).join('')).toHaveLength(250)
  })
})
