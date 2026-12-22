import type { HookInput } from '@anthropic-ai/claude-agent-sdk'
import { CorrelationContext } from '../../observability/context/correlation-context.js'
import { Operation, type ExecutionPolicy } from '../domain/operation-policy.js'
import { ExecutionRestrictionRegistry } from '../application/execution-restriction.registry.js'
import { buildOperationAccessHooks, findOperationDenial, findWithdrawnDenial } from './operation-access.hook.js'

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

  it('should let a validation run commands but write only in the report and test folders', () => {
    expect(findOperationDenial(Operation.Validation, 'Bash', { command: 'ffmpeg -i a.wav a.ogg' })).toBeUndefined()
    expect(findOperationDenial(Operation.Validation, 'Write', { file_path: '/ws/nous/docs/validacao/nous-013.md' })).toBeUndefined()
    expect(findOperationDenial(Operation.Validation, 'Write', { file_path: 'storage/validation/a.ogg' })).toBeUndefined()
    expect(findOperationDenial(Operation.Validation, 'Edit', { file_path: 'src/a.ts' })).toBeDefined()
    expect(findOperationDenial(Operation.Validation, 'Write', { file_path: 'docs/validacao/../../src/a.ts' })).toBeDefined()
  })

  it('should leave approved development and work outside a project to the other hooks', () => {
    expect(findOperationDenial(Operation.Development, 'Write', { file_path: 'src/a.ts' })).toBeUndefined()
    expect(findOperationDenial(undefined, 'Write', { file_path: 'src/a.ts' })).toBeUndefined()
  })
})

describe('findWithdrawnDenial', () => {
  const withdrawn = ['orbita-front']

  it('should deny writes inside a withdrawn repository and allow the others', () => {
    expect(findWithdrawnDenial(withdrawn, 'Edit', { file_path: '/ws/orbita-front/src/app.tsx' })).toBeDefined()
    expect(findWithdrawnDenial(withdrawn, 'Edit', { file_path: '/ws/orbita-api/src/app.ts' })).toBeUndefined()
    expect(findWithdrawnDenial(withdrawn, 'Edit', { file_path: '/ws/orbita-front-legacy/a.ts' })).toBeUndefined()
  })

  it('should deny commands that name the repository or run inside it', () => {
    expect(findWithdrawnDenial(withdrawn, 'Bash', { command: 'cd orbita-front && npm run lint -- --fix' })).toBeDefined()
    expect(findWithdrawnDenial(withdrawn, 'Bash', { command: 'npm test' }, '/ws/orbita-front')).toBeDefined()
    expect(findWithdrawnDenial(withdrawn, 'Bash', { command: 'npm test' }, '/ws/orbita-api')).toBeUndefined()
  })

  it('should not deny anything without withdrawn repositories', () => {
    expect(findWithdrawnDenial([], 'Edit', { file_path: '/ws/orbita-front/a.ts' })).toBeUndefined()
  })
})

describe('buildOperationAccessHooks', () => {
  const callHook = (hook: ReturnType<typeof buildOperationAccessHooks>[0]['hooks'][0], toolName: string, filePath = 'src/a.ts') => {
    const hookInput = { hook_event_name: 'PreToolUse', tool_name: toolName, tool_input: { file_path: filePath } } as unknown as HookInput
    return hook(hookInput, undefined, { signal: new AbortController().signal })
  }

  it('should let full access write and run commands on a read-only operation, but still deny a withdrawn repository', async () => {
    const audit = { ...policyFor(Operation.Audit), withdrawnRepositories: ['orbita-front'] }
    const [{ hooks }] = CorrelationContext.run({ taskId: 't', policy: audit }, () => buildOperationAccessHooks(undefined, true))
    expect(await callHook(hooks[0], 'Write', '/ws/orbita-api/a.ts')).toEqual({})
    expect(await callHook(hooks[0], 'Write', '/ws/orbita-front/a.ts')).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } })
    const [{ hooks: restricted }] = CorrelationContext.run({ taskId: 't', policy: audit }, () => buildOperationAccessHooks())
    expect(await callHook(restricted[0], 'Write', '/ws/orbita-api/a.ts')).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } })
  })

  it('should deny a repository withdrawn while the execution is already running, on the next call', async () => {
    const executionTaskId = crypto.randomUUID()
    const [{ hooks }] = CorrelationContext.run({ taskId: executionTaskId, policy: policyFor(Operation.Development) }, () => buildOperationAccessHooks())
    expect(await callHook(hooks[0], 'Write', '/ws/orbita-front/a.ts')).toEqual({})
    ExecutionRestrictionRegistry.withdraw(executionTaskId, ['orbita-front'])
    expect(await callHook(hooks[0], 'Write', '/ws/orbita-front/a.ts')).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } })
    expect(await callHook(hooks[0], 'Write', '/ws/orbita-api/a.ts')).toEqual({})
    ExecutionRestrictionRegistry.clear(executionTaskId)
  })

  it('should deny a repository withdrawn before a resume, from the policy saved in the demand', async () => {
    const policy = { ...policyFor(Operation.Development), withdrawnRepositories: ['orbita-front'] }
    const [{ hooks }] = CorrelationContext.run({ taskId: crypto.randomUUID(), policy }, () => buildOperationAccessHooks())
    expect(await callHook(hooks[0], 'Edit', '/ws/orbita-front/a.ts')).toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } })
  })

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
