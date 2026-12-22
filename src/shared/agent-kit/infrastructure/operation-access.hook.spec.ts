import type { HookInput } from '@anthropic-ai/claude-agent-sdk'
import { CorrelationContext } from '../../observability/context/correlation-context.js'
import { Operation, type ExecutionPolicy } from '../domain/operation-policy.js'
import { buildOperationAccessHooks, findOperationDenial } from './operation-access.hook.js'

const policyFor = (operation: Operation): ExecutionPolicy => ({
  slug: 'orbita',
  professional: true,
  confidential: true,
  operation,
  complexity: 'medium',
  approved: true,
  repositories: ['orbita-api'],
})

describe('findOperationDenial', () => {
  it.each(['Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Bash'])('should deny %s in a read-only audit', (toolName) => {
    expect(findOperationDenial(Operation.Audit, toolName, { file_path: 'src/a.ts', command: 'npm test' })).toBeDefined()
  })

  it.each(['Read', 'Glob', 'Grep', 'mcp__nous__repository_audit'])('should allow %s in a read-only audit', (toolName) => {
    expect(findOperationDenial(Operation.Audit, toolName, {})).toBeUndefined()
  })

  it('should allow only markdown writes in a documentation task', () => {
    expect(findOperationDenial(Operation.Documentation, 'Edit', { file_path: 'docs/a.md' })).toBeUndefined()
    expect(findOperationDenial(Operation.Documentation, 'Edit', { file_path: 'src/a.ts' })).toBeDefined()
    expect(findOperationDenial(Operation.Documentation, 'Bash', { command: 'ls' })).toBeDefined()
  })

  it('should leave approved development and work outside a project to the other hooks', () => {
    expect(findOperationDenial(Operation.Development, 'Write', { file_path: 'src/a.ts' })).toBeUndefined()
    expect(findOperationDenial(undefined, 'Write', { file_path: 'src/a.ts' })).toBeUndefined()
  })
})

describe('buildOperationAccessHooks', () => {
  const callHook = (hook: ReturnType<typeof buildOperationAccessHooks>[0]['hooks'][0], toolName: string) => {
    const hookInput = { hook_event_name: 'PreToolUse', tool_name: toolName, tool_input: { file_path: 'src/a.ts' } } as unknown as HookInput
    return hook(hookInput, undefined, { signal: new AbortController().signal })
  }

  it('should keep denying a write after leaving the context the hook was built in', async () => {
    const [{ hooks }] = CorrelationContext.run({ policy: policyFor(Operation.Audit) }, () => buildOperationAccessHooks())
    expect(await callHook(hooks[0], 'Write')).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } })
    expect(await callHook(hooks[0], 'Read')).toEqual({})
  })

  it('should not register anything without a project policy', () => {
    expect(buildOperationAccessHooks()).toEqual([])
  })

  it('should only match tools that can write', () => {
    const [{ matcher }] = buildOperationAccessHooks(Operation.Audit)
    expect(matcher).toBe('Write|Edit|MultiEdit|NotebookEdit|Bash')
  })
})
