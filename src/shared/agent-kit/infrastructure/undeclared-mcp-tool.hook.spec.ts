import type { HookInput } from '@anthropic-ai/claude-agent-sdk'
import { buildUndeclaredMcpToolHooks } from './undeclared-mcp-tool.hook.js'

const allowedTools = ['Read', 'mcp__arxiv', 'mcp__tbfernandes__list_tasks']

async function callHook(toolName: string) {
  const [preToolUseMatcher] = buildUndeclaredMcpToolHooks(allowedTools)
  const hookInput = { hook_event_name: 'PreToolUse', tool_name: toolName, tool_input: {} } as HookInput
  return preToolUseMatcher.hooks[0](hookInput, undefined, { signal: new AbortController().signal })
}

describe('buildUndeclaredMcpToolHooks', () => {
  it.each(['mcp__tbfernandes__delete_task', 'mcp__tbfernandes__list_tasks_all', 'mcp__gitbook__create_site', 'mcp__arxiv_other__search'])(
    'should deny %s when the agent did not declare it',
    async (toolName) => {
      await expect(callHook(toolName)).resolves.toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } })
    },
  )

  it.each(['mcp__tbfernandes__list_tasks', 'mcp__arxiv__search_papers'])('should not interfere with %s when it was declared', async (toolName) => {
    await expect(callHook(toolName)).resolves.toEqual({})
  })

  it('should block the tool call when the hook itself fails', () => {
    expect(buildUndeclaredMcpToolHooks(allowedTools)[0].onFailure).toBe('block')
  })
})
