import type { HookInput } from '@anthropic-ai/claude-agent-sdk'
import { buildExactCommandHooks, isListedCommand } from './exact-command.hook.js'

describe('exact command hook', () => {
  const allowlist = ['git push origin nous/orb-001']

  it.each([
    ['git push origin nous/orb-001', true],
    ['git status', true],
    ['git push --force origin nous/orb-001', false],
    ['git push origin nous/orb-001 && rm -rf /', false],
    ['git push origin main', false],
    ['', false],
  ])('%s → %s', (command, expected) => {
    expect(isListedCommand(command, allowlist)).toBe(expected)
  })

  it('denies anything outside the validated list', async () => {
    const [{ hooks }] = buildExactCommandHooks(allowlist)
    const run = (command: string) =>
      hooks[0]({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } } as unknown as HookInput, undefined, {
        signal: new AbortController().signal,
      })
    expect(await run('git push origin nous/orb-001')).toEqual({})
    expect(await run('rm -rf node_modules')).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } })
  })
})
