import { activity } from '../domain/activity.js'
import { CorrelationContext } from '../../observability/context/correlation-context.js'
import { Operation } from '../domain/operation-policy.js'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { query } from '@anthropic-ai/claude-agent-sdk'
import type { HookInput } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { DomainException } from '../../domain/exceptions/domain.exception.js'
import { AgentKnowledgePort } from '../application/ports/agent-knowledge.port.js'
import { AgentContextComposerService } from '../application/services/agent-context-composer.service.js'
import { AgentToolProviderRegistry } from '../application/services/agent-tool-provider.registry.js'
import { AgentExecutionTrackerService } from '../application/services/agent-execution-tracker.service.js'
import { AgentAccountEnum } from '../domain/agent-account.enum.js'
import { AgentDefinitionType, AgentOutputType, defineAgent } from '../domain/agent-definition.type.js'
import { AgentExecutionEntity } from '../domain/agent-execution.entity.js'
import { AgentMcpServerEnum } from '../domain/agent-mcp-server.js'
import { AgentPermissionModeEnum } from '../domain/agent-permission-mode.enum.js'
import { AgentProviderEnum } from '../domain/agent-provider.enum.js'
import { AgentRoleEnum } from '../domain/agent-role.enum.js'
import { AgentToolPresets, allowCommand, defineAgentTool } from '../domain/agent-tool.js'
import { ClaudeAgentSdkRuntime } from './claude-agent-sdk.runtime.js'

import { runLocalCodex } from './codex-local.runtime.js'
import { AgentUsageLimitError } from '../domain/agent-usage-limit.error.js'
vi.mock('./codex-local.runtime.js', () => ({ runLocalCodex: vi.fn() }))

vi.mock('@anthropic-ai/claude-agent-sdk', () => ({
  query: vi.fn(),
  USAGE_LIMIT_ERROR_PREFIXES: ["You've hit your"],
  tool: vi.fn((name: string, description: string, input: unknown, handler: unknown) => ({ name, description, input, handler })),
  createSdkMcpServer: vi.fn((serverOptions: unknown) => serverOptions),
}))

function asWorkReviewer(runtime: ClaudeAgentSdkRuntime) {
  return CorrelationContext.run(
    {
      taskId: 't',
      projectId: 'k',
      trelloCardId: 'c',
      projectAgents: ['reviewer'],
      policy: {
        slug: 'orbita',
        professional: true,
        confidential: true,
        operation: Operation.Development,
        complexity: 'high',
        approved: true,
        repositories: [],
      },
    },
    () => runtime.run(reviewerDefinition, { prompt: 'review', taskId: 't' }),
  )
}
const reviewerDefinition: AgentDefinitionType = {
  name: 'reviewer',
  role: AgentRoleEnum.REVIEWER,
  systemPrompt: 'review',
  allowedTools: ['Read'],
  permissionMode: AgentPermissionModeEnum.DONT_ASK,
  maxTurns: 5,
}

const ReviewVerdictSchema = z.object({ approved: z.boolean(), issues: z.array(z.string()) })

const structuredReviewerDefinition = defineAgent({
  ...reviewerDefinition,
  allowedTools: [...AgentToolPresets.READ_ONLY, allowCommand('npm test:*')],
  outputSchema: ReviewVerdictSchema,
  customTools: [
    defineAgentTool({
      name: 'find_task',
      description: 'Finds a task by id',
      input: { taskId: z.string() },
      handle: async ({ taskId }) => {
        if (taskId === 'missing') {
          throw new Error('task not found')
        }
        return { taskId, status: 'RUNNING' }
      },
    }),
  ],
})

const modelUsage = {
  'claude-opus-5-5': { inputTokens: 100, outputTokens: 50, cacheReadInputTokens: 10, cacheCreationInputTokens: 5, costUSD: 0.02 },
  'claude-haiku-5-5': { inputTokens: 20, outputTokens: 10, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.001 },
}

function buildResultMessage(overrides: Record<string, unknown>) {
  return {
    type: 'result',
    duration_ms: 1200,
    duration_api_ms: 900,
    num_turns: 3,
    total_cost_usd: 0.021,
    stop_reason: 'end_turn',
    permission_denials: [],
    usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    modelUsage,
    session_id: 'session-1',
    ...overrides,
  }
}

function mockSdkStream(messages: unknown[]): void {
  vi.mocked(query).mockReturnValue(
    Object.assign(
      (async function* () {
        for (const message of messages) {
          if (typeof message === 'function') await message()
          else yield message
        }
      })(),
      {
        usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: vi.fn(async () => undefined),
        close: vi.fn(),
      },
    ) as unknown as ReturnType<typeof query>,
  )
}

function findQueryOptions() {
  return vi.mocked(query).mock.calls[0][0].options!
}

function buildTracker() {
  return {
    start: vi.fn(async (startProps) => AgentExecutionEntity.start(startProps)),
    recordSession: vi.fn(async () => undefined),
    observe: vi.fn(),
    recordToolRequest: vi.fn(async () => undefined),
    recordProgress: vi.fn(),
    runWithHeartbeat: vi.fn((_execution: unknown, run: () => Promise<unknown>) => run()),
    recordApiRetry: vi.fn(async () => undefined),
    complete: vi.fn(async () => undefined),
    fail: vi.fn(async () => undefined),
  }
}

function buildRuntime(agentExecutionTracker = buildTracker(), findManyByIds: AgentKnowledgePort['findManyByIds'] = async () => []): ClaudeAgentSdkRuntime {
  return new ClaudeAgentSdkRuntime(
    agentExecutionTracker as unknown as AgentExecutionTrackerService,
    new AgentContextComposerService({ findManyByIds } satisfies AgentKnowledgePort),
  )
}

describe('ClaudeAgentSdkRuntime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('AGENT_WORK_PROJECTS', 'orbita')
  })

  it('marks an interrupted SDK tool as canceled', async () => {
    const tracker = buildTracker()
    mockSdkStream([
      { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'cancel', name: 'Read', input: { file_path: 'src/main.ts' } }] } },
      () =>
        findQueryOptions()
          .hooks!.PostToolUseFailure!.at(-1)!
          .hooks[0]({ hook_event_name: 'PostToolUseFailure', is_interrupt: true, tool_use_id: 'cancel' } as HookInput, undefined, {
            signal: new AbortController().signal,
          }),
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'cancel', is_error: true }] } },
      buildResultMessage({ subtype: 'success', result: 'fim', is_error: false }),
    ])
    await buildRuntime(tracker).run(reviewerDefinition, { prompt: 'p', taskId: 'task-1' })
    expect(tracker.observe.mock.calls.map(([, e]) => e.phase)).toEqual(['requested', 'canceled'])
  })
  it('correlates command failure and edit results without retaining private output', async () => {
    const tracker = buildTracker()
    mockSdkStream([
      {
        type: 'assistant',
        message: {
          content: [
            { type: 'tool_use', id: 'cmd', name: 'Bash', input: { command: 'npm test' } },
            { type: 'tool_use', id: 'edit', name: 'Edit', input: { file_path: 'src/main.ts', old_string: 'return false', new_string: 'return true' } },
          ],
        },
      },
      { type: 'tool_progress', tool_use_id: 'cmd', tool_name: 'Bash' },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'edit', content: 'private' }] } },
      {
        type: 'user',
        tool_use_result: { exitCode: 1 },
        message: { content: [{ type: 'tool_result', tool_use_id: 'cmd', content: 'secret\nTests 2 failed', is_error: true }] },
      },
      buildResultMessage({ subtype: 'success', result: 'fim', is_error: false }),
    ])
    await buildRuntime(tracker).run(reviewerDefinition, { prompt: 'p', taskId: 'task-1' })
    const events = tracker.observe.mock.calls.map(([, e]) => activity(e))
    expect(events.map((e) => e.phase)).toEqual(['requested', 'requested', 'running', 'success', 'failed'])
    expect(events[1].details.diff).toBe('-return false\n+return true')
    expect(events[4].details).toMatchObject({ cmd: 'npm test', result: 'Tests 2 failed', exitCode: 1 })
    expect(JSON.stringify(events)).not.toMatch(/secret|private/)
  })

  it('should track session, tools, retries and final metrics when the agent succeeds', async () => {
    const agentExecutionTracker = buildTracker()
    mockSdkStream([
      { type: 'system', subtype: 'init', session_id: 'session-1', model: 'claude-opus-5-5' },
      { type: 'system', subtype: 'api_retry', attempt: 1, max_retries: 3, error_status: 529, error: 'overloaded' },
      {
        type: 'assistant',
        message: {
          content: [
            { type: 'text', text: 'segredo' },
            { type: 'tool_use', id: 'read1', name: 'Read', input: { file_path: '/x' } },
          ],
        },
      },
      { type: 'tool_progress', tool_use_id: 'read1', tool_name: 'Read' },
      { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'read1', content: 'private' }] } },
      buildResultMessage({ subtype: 'success', result: 'aprovado', is_error: false }),
    ])

    const agentExecutionResult = await buildRuntime(agentExecutionTracker).run(reviewerDefinition, { prompt: 'p', taskId: 'task-1' })

    expect(agentExecutionTracker.observe.mock.calls.map(([, event]) => event.phase)).toEqual(['requested', 'running', 'success'])
    expect(agentExecutionTracker.start).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: 'task-1', agentId: 'reviewer', agentRole: AgentRoleEnum.REVIEWER, provider: AgentProviderEnum.ANTHROPIC }),
    )
    expect(agentExecutionTracker.recordSession).toHaveBeenCalledWith(expect.any(AgentExecutionEntity), 'session-1', 'claude-opus-5-5')
    expect(agentExecutionTracker.recordApiRetry).toHaveBeenCalledWith(expect.any(AgentExecutionEntity), {
      attempt: 1,
      maxRetries: 3,
      errorStatus: 529,
      error: 'overloaded',
    })
    expect(agentExecutionTracker.recordToolRequest).toHaveBeenCalledWith(expect.any(AgentExecutionEntity), 'Read', undefined)
    expect(agentExecutionTracker.complete).toHaveBeenCalledWith(
      expect.any(AgentExecutionEntity),
      expect.objectContaining({
        durationMs: 1200,
        durationApiMs: 900,
        turns: 3,
        estimatedCostUsd: 0.021,
        tokenUsage: { inputTokens: 120, outputTokens: 60, cacheReadInputTokens: 10, cacheCreationInputTokens: 5 },
      }),
    )
    expect(agentExecutionResult).toEqual(expect.objectContaining({ output: 'aprovado', sessionId: 'session-1', costUsd: 0.021, turns: 3 }))
  })

  it.each([
    [true, 'economico'],
    [false, 'principal'],
  ] as const)('selects the configured model for economy=%s', async (economyModel, expected) => {
    vi.stubEnv('AGENT_ECONOMY_MODEL', 'economico')
    vi.stubEnv('ANTHROPIC_MODEL', 'principal')
    try {
      mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])
      await buildRuntime().run({ ...reviewerDefinition, economyModel }, { prompt: 'p' })
      expect(findQueryOptions().model).toBe(expected)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('should offer only the declared skills and let the agent read their files when the definition has skills', async () => {
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run({ ...reviewerDefinition, skills: ['owasp-security'] }, { prompt: 'p' })

    const queryOptions = findQueryOptions()
    const skillsPath = path.resolve('capabilities')
    expect(queryOptions).toMatchObject({
      skills: ['nous:owasp-security'],
      plugins: [{ type: 'local', path: skillsPath, skipMcpDiscovery: true }],
      tools: ['Read', 'Skill'],
    })
    expect(queryOptions.allowedTools).toContain(`Read(/${skillsPath}/skills/owasp-security/**)`)
    expect(queryOptions.systemPrompt).toMatchObject({ type: 'preset', preset: 'claude_code', append: expect.stringContaining('não mudam o seu papel') })
  })

  it('should send only the own prompt when the role is outside the Claude Code prompt list', async () => {
    vi.stubEnv('AGENT_CLAUDE_CODE_PROMPT_ROLES', 'developer')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run(reviewerDefinition, { prompt: 'p' })

    vi.unstubAllEnvs()
    expect(findQueryOptions().systemPrompt).toBe('review')
  })

  it('should not load the skill library when the definition has no skills', async () => {
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run(reviewerDefinition, { prompt: 'p' })

    expect(findQueryOptions()).toMatchObject({ tools: ['Read'], skills: undefined, plugins: undefined, systemPrompt: { type: 'preset', preset: 'claude_code', append: 'review' } })
  })

  it('should fail before calling the model when a declared skill does not exist', async () => {
    const agentExecutionTracker = buildTracker()

    await expect(buildRuntime(agentExecutionTracker).run({ ...reviewerDefinition, skills: ['missing'] }, { prompt: 'p' })).rejects.toThrow(DomainException)

    expect(query).not.toHaveBeenCalled()
    expect(agentExecutionTracker.fail).toHaveBeenCalled()
  })

  it('should record which skill was opened without recording other tool inputs', async () => {
    const agentExecutionTracker = buildTracker()
    const content = [{ type: 'tool_use', name: 'Skill', input: { skill: 'nous:owasp-security', args: 'segredo' } }]
    mockSdkStream([{ type: 'assistant', message: { content } }, buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime(agentExecutionTracker).run(reviewerDefinition, { prompt: 'p' })

    expect(agentExecutionTracker.recordToolRequest).toHaveBeenCalledExactlyOnceWith(expect.any(AgentExecutionEntity), 'Skill', 'nous:owasp-security')
  })

  it('should block destructive commands and secret files even when full access is enabled', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'true')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run(reviewerDefinition, { prompt: 'p' })

    expect(findQueryOptions().hooks?.PreToolUse?.map(({ matcher }) => matcher)).toEqual(['mcp__.*', 'Bash', 'Read|Write|Edit|Glob|Grep|Bash', 'Read'])
    vi.unstubAllEnvs()
  })

  it('should drop only the destructive command hook when root access is enabled on top of full access', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'true')
    vi.stubEnv('AGENT_ROOT_ACCESS', 'true')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run(reviewerDefinition, { prompt: 'p' })

    expect(findQueryOptions().hooks?.PreToolUse?.map(({ matcher }) => matcher)).toEqual(['mcp__.*', 'Read|Write|Edit|Glob|Grep|Bash', 'Read'])
    vi.unstubAllEnvs()
  })

  it('should run the machine operator with every tool and no protection hook when it is unrestricted', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'false')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run({ ...reviewerDefinition, name: 'machine-operator', role: AgentRoleEnum.MACHINE_OPERATOR, unrestricted: true }, { prompt: 'p' })

    const queryOptions = findQueryOptions()
    expect(queryOptions.hooks?.PreToolUse?.map(({ matcher }) => matcher)).toEqual(['mcp__.*'])
    expect(queryOptions.permissionMode).toBe('bypassPermissions')
    expect(queryOptions.tools).toEqual(expect.arrayContaining(['Bash', 'Write', 'Edit', 'Read']))
    vi.unstubAllEnvs()
  })

  it('should run James on the owner turn with every tool and no protection hook, even without full access', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'false')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run({ ...reviewerDefinition, name: 'conversational', role: AgentRoleEnum.CONVERSATIONAL, unrestricted: true }, { prompt: 'p' })

    const queryOptions = findQueryOptions()
    expect(queryOptions.hooks?.PreToolUse?.map(({ matcher }) => matcher)).toEqual(['mcp__.*'])
    expect(queryOptions.permissionMode).toBe('bypassPermissions')
    expect(queryOptions.tools).toEqual(expect.arrayContaining(['Bash', 'Write', 'Edit', 'Read']))
    vi.unstubAllEnvs()
  })

  it('should ignore the unrestricted flag outside James and the machine operator', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'false')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run({ ...reviewerDefinition, unrestricted: true }, { prompt: 'p' })

    expect(findQueryOptions().hooks?.PreToolUse?.map(({ matcher }) => matcher)).toContain('Read|Write|Edit|Glob|Grep|Bash')
    vi.unstubAllEnvs()
  })

  it('should keep the destructive command hook when root access is enabled without full access', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'false')
    vi.stubEnv('AGENT_ROOT_ACCESS', 'true')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run(reviewerDefinition, { prompt: 'p' })

    expect(findQueryOptions().hooks?.PreToolUse?.map(({ matcher }) => matcher)).toContain('Bash')
    vi.unstubAllEnvs()
  })

  it('should send the definition maxTurns to the SDK and record the same value on the execution', async () => {
    const agentExecutionTracker = buildTracker()
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime(agentExecutionTracker).run(reviewerDefinition, { prompt: 'p' })

    expect(findQueryOptions().maxTurns).toBe(reviewerDefinition.maxTurns)
    expect(agentExecutionTracker.start).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ maxTurns: reviewerDefinition.maxTurns }) }),
    )
  })

  it('should record the failure with metrics when the SDK returns an error result', async () => {
    const agentExecutionTracker = buildTracker()
    mockSdkStream([buildResultMessage({ subtype: 'error_max_turns', is_error: true, errors: [] })])

    await expect(buildRuntime(agentExecutionTracker).run(reviewerDefinition, { prompt: 'p' })).rejects.toThrow(DomainException)

    expect(agentExecutionTracker.fail).toHaveBeenCalledWith(expect.any(AgentExecutionEntity), 'error_max_turns', expect.objectContaining({ turns: 3 }))
    expect(agentExecutionTracker.complete).not.toHaveBeenCalled()
  })

  it('should record the failure without metrics when the SDK stream throws', async () => {
    const agentExecutionTracker = buildTracker()
    vi.mocked(query).mockReturnValue(
      Object.assign(
        (async function* () {
          yield* []
          throw new Error('process exited')
        })(),
        { usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: vi.fn(async () => undefined), close: vi.fn() },
      ) as unknown as ReturnType<typeof query>,
    )

    await expect(buildRuntime(agentExecutionTracker).run(reviewerDefinition, { prompt: 'p' })).rejects.toThrow('process exited')

    expect(agentExecutionTracker.fail).toHaveBeenCalledWith(expect.any(AgentExecutionEntity), 'process exited')
  })

  it('should infer the output type from the zod schema when defining an agent', () => {
    expectTypeOf<AgentOutputType<typeof structuredReviewerDefinition>>().toEqualTypeOf<{ approved: boolean; issues: string[] }>()
    expectTypeOf<AgentOutputType<typeof reviewerDefinition>>().toEqualTypeOf<string>()
  })

  it('should send the JSON schema and return the validated structured output when the agent declares an output schema', async () => {
    mockSdkStream([buildResultMessage({ subtype: 'success', result: '', structured_output: { approved: true, issues: [] } })])

    const agentExecutionResult = await buildRuntime().run(structuredReviewerDefinition, { prompt: 'p' })

    expect(findQueryOptions().outputFormat).toEqual({
      type: 'json_schema',
      schema: expect.objectContaining({ type: 'object', required: ['approved', 'issues'], additionalProperties: false }),
    })
    expect(agentExecutionResult.output).toEqual({ approved: true, issues: [] })
  })

  it('should keep the definition permission mode and no extra directories when full access is disabled', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'false')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run(reviewerDefinition, { prompt: 'p' })

    expect(findQueryOptions()).toMatchObject({ permissionMode: AgentPermissionModeEnum.DONT_ASK })
    expect(findQueryOptions().additionalDirectories).toBeUndefined()
    expect(findQueryOptions().allowDangerouslySkipPermissions).toBeUndefined()
    vi.unstubAllEnvs()
  })

  it('should bypass permissions and open the configured directories when full access is enabled', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'true')
    vi.stubEnv('AGENT_ADDITIONAL_DIRECTORIES', '/,/home/dev')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run(reviewerDefinition, { prompt: 'p' })

    expect(findQueryOptions()).toMatchObject({
      permissionMode: AgentPermissionModeEnum.BYPASS_PERMISSIONS,
      allowDangerouslySkipPermissions: true,
      additionalDirectories: ['/', '/home/dev'],
      tools: ['Read'],
    })
    vi.unstubAllEnvs()
  })

  it('should give an approved project task the full tool set without permission checks, keeping the safety hooks', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'true')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])
    const policy = {
      slug: 'nous',
      professional: false,
      confidential: false,
      operation: Operation.Management,
      complexity: 'medium' as const,
      approved: true,
      repositories: [],
    }

    await CorrelationContext.run({ taskId: 't', projectId: 'p', trelloCardId: 'c', projectAgents: ['developer'], policy }, () =>
      buildRuntime().run({ ...reviewerDefinition, role: AgentRoleEnum.DEVELOPER }, { taskId: 't', workspacePath: '/tmp', prompt: 'valide o áudio' }),
    )

    expect(findQueryOptions()).toMatchObject({
      permissionMode: AgentPermissionModeEnum.BYPASS_PERMISSIONS,
      tools: ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Bash', 'WebSearch', 'WebFetch'],
    })
    expect(findQueryOptions().hooks?.PreToolUse?.map(({ matcher }) => matcher)).toEqual([
      'mcp__.*',
      'Bash',
      'Read|Write|Edit|Glob|Grep|Bash',
      'Write|Edit|MultiEdit|NotebookEdit|Bash',
      'Read',
    ])
    vi.unstubAllEnvs()
  })

  it('should stay confined to its folder without bypassing permissions when full access is enabled', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'true')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run({ ...reviewerDefinition, confinedTo: 'library/masters' }, { prompt: 'p', workspacePath: '/other' })

    expect(findQueryOptions()).toMatchObject({ permissionMode: AgentPermissionModeEnum.DONT_ASK, cwd: path.resolve('library/masters') })
    expect(findQueryOptions().additionalDirectories).toBeUndefined()
    expect(findQueryOptions().allowDangerouslySkipPermissions).toBeUndefined()
    vi.unstubAllEnvs()
  })

  it('should keep the inherited environment when running on the personal account without a configured directory', async () => {
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run(reviewerDefinition, { prompt: 'p' })

    const inherited = findQueryOptions().env
    expect(inherited?.PATH ?? process.env.PATH).toBe(process.env.PATH)
    expect(inherited?.CLAUDE_CONFIG_DIR).toBeUndefined()
  })

  it('does not forward board or chat credentials to the Claude process', async () => {
    vi.stubEnv('TRELLO_TOKEN', 'fixture').stubEnv('SLACK_BOT_TOKEN', 'fixture')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])
    await buildRuntime().run(reviewerDefinition, { prompt: 'p' })
    expect(Object.keys(findQueryOptions().env ?? {}).filter((key) => /^(SLACK|TRELLO)_/.test(key))).toEqual([])
    expect(findQueryOptions().env?.PATH).toBe(process.env.PATH)
    vi.unstubAllEnvs()
  })

  it('requires actual git evidence when fetch is part of the approved audit', async () => {
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'Concluído' })])
    const policy = {
      slug: 'nous',
      operation: Operation.Audit,
      professional: false,
      confidential: false,
      approved: true,
      complexity: 'medium' as const,
      repositories: ['api'],
      auditRepositories: ['api'],
      fetch: true,
    }
    await expect(
      CorrelationContext.run({ taskId: 't', projectId: 'p', trelloCardId: 'c', projectAgents: ['developer'], policy }, () =>
        buildRuntime().run({ ...reviewerDefinition, role: AgentRoleEnum.DEVELOPER }, { taskId: 't', workspacePath: '/tmp', prompt: 'git fetch' }),
      ),
    ).rejects.toThrow('Faltam evidências')
  })

  it('rejects an unverified work login even if the prompt names the project', async () => {
    await expect(buildRuntime().run(reviewerDefinition, { account: AgentAccountEnum.WORK, prompt: 'orbita' })).rejects.toThrow('Conta solicitada')
  })

  it('should point CLAUDE_CONFIG_DIR to the work login when the execution runs on the work account', async () => {
    vi.stubEnv('AGENT_WORK_CLAUDE_CONFIG_DIR', '/home/dev/.claude-work')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await asWorkReviewer(buildRuntime())

    expect(findQueryOptions().env).toMatchObject({ CLAUDE_CONFIG_DIR: '/home/dev/.claude-work' })
    vi.unstubAllEnvs()
  })

  it('should fail instead of using the personal login when the work account has no configured directory', async () => {
    const agentExecutionTracker = buildTracker()
    vi.stubEnv('AGENT_WORK_CLAUDE_CONFIG_DIR', '')

    await expect(asWorkReviewer(buildRuntime(agentExecutionTracker))).rejects.toThrow(DomainException)

    expect(agentExecutionTracker.fail).toHaveBeenCalled()
    vi.unstubAllEnvs()
  })

  it('should fail the execution when the structured output does not match the schema', async () => {
    const agentExecutionTracker = buildTracker()
    mockSdkStream([buildResultMessage({ subtype: 'success', result: '', structured_output: { approved: 'yes' } })])

    await expect(buildRuntime(agentExecutionTracker).run(structuredReviewerDefinition, { prompt: 'p' })).rejects.toThrow(DomainException)

    expect(agentExecutionTracker.fail).toHaveBeenCalledWith(expect.any(AgentExecutionEntity), expect.stringContaining('approved'), expect.anything())
    expect(agentExecutionTracker.complete).not.toHaveBeenCalled()
  })

  it('should expose custom tools through an in-process MCP server and allow them when the agent declares custom tools', async () => {
    mockSdkStream([buildResultMessage({ subtype: 'success', result: '', structured_output: { approved: true, issues: [] } })])

    await buildRuntime().run(structuredReviewerDefinition, { prompt: 'p' })

    const queryOptions = findQueryOptions()
    const findTaskTool = (queryOptions.mcpServers!['agent-tools'] as unknown as { tools: Array<{ handler: (input: unknown) => Promise<unknown> }> }).tools[0]
    expect(queryOptions.tools).toEqual(['Read', 'Glob', 'Grep', 'Bash'])
    expect(queryOptions.allowedTools).toEqual(['Read', 'Glob', 'Grep', 'Bash(npm test:*)', 'mcp__agent-tools__find_task'])
    await expect(findTaskTool.handler({ taskId: 't1' })).resolves.toEqual({ content: [{ type: 'text', text: '{"taskId":"t1","status":"RUNNING"}' }] })
    await expect(findTaskTool.handler({ taskId: 'missing' })).resolves.toEqual({ isError: true, content: [{ type: 'text', text: 'task not found' }] })
  })

  it('should send the declared knowledge in the system prompt and track only its ids when the agent declares knowledge', async () => {
    const agentExecutionTracker = buildTracker()
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime(agentExecutionTracker, async () => [{ id: 'global/security', content: 'Sem segredos.' }]).run(
      { ...reviewerDefinition, knowledge: ['global/security'] },
      { prompt: 'p' },
    )

    const { metadata } = agentExecutionTracker.start.mock.calls[0][0]
    expect(findQueryOptions().systemPrompt).toMatchObject({ append: expect.stringContaining('Sem segredos.') })
    expect(metadata.knowledge).toEqual(['global/security'])
    expect(JSON.stringify(metadata)).not.toContain('Sem segredos.')
  })

  it('should fail the execution without calling the model when the knowledge can not be resolved', async () => {
    const agentExecutionTracker = buildTracker()
    const findManyByIds = async () => Promise.reject(new Error('knowledge not found: global/missing'))

    await expect(
      buildRuntime(agentExecutionTracker, findManyByIds).run({ ...reviewerDefinition, knowledge: ['global/missing'] }, { prompt: 'p' }),
    ).rejects.toThrow('global/missing')

    expect(query).not.toHaveBeenCalled()
    expect(agentExecutionTracker.fail).toHaveBeenCalledWith(expect.any(AgentExecutionEntity), 'knowledge not found: global/missing')
  })

  it('should ignore account connectors and deny undeclared mcp tools when full access is enabled', async () => {
    vi.stubEnv('AGENT_FULL_ACCESS', 'true')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run({ ...reviewerDefinition, mcpServers: [{ server: AgentMcpServerEnum.CONTEXT7, tools: ['query-docs'] }] }, { prompt: 'p' })

    const { strictMcpConfig, hooks } = findQueryOptions()
    const callHook = (toolName: string) =>
      hooks!.PreToolUse![0].hooks[0]({ hook_event_name: 'PreToolUse', tool_name: toolName } as HookInput, undefined, {
        signal: new AbortController().signal,
      })
    expect(strictMcpConfig).toBe(true)
    await expect(callHook('mcp__context7__query-docs')).resolves.toEqual({})
    await expect(callHook('mcp__context7__other')).resolves.toMatchObject({ hookSpecificOutput: { permissionDecision: 'deny' } })
    vi.unstubAllEnvs()
  })
})

describe('Codex quota fallback', () => {
  beforeEach(() => {
    vi.stubEnv('AGENT_WORK_PROJECTS', 'orbita')
    vi.clearAllMocks()
    vi.stubEnv('AGENT_WORK_CODEX_HOME', '')
    vi.stubEnv('AGENT_CODEX_MODEL', 'codex-test')
  })
  afterEach(() => vi.unstubAllEnvs())

  function primary(messages: unknown[], utilization: number) {
    const close = vi.fn()
    const session = Object.assign(
      (async function* () {
        yield* messages
      })(),
      {
        usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: vi.fn(async () => ({
          rate_limits_available: true,
          rate_limits: { five_hour: { utilization } },
        })),
        close,
      },
    )
    vi.mocked(query).mockReturnValueOnce(session as unknown as ReturnType<typeof query>)
    return close
  }

  it.each([true, false])('routes preflight or runtime exhaustion through the same agent policy (preflight=%s)', async (preflight) => {
    const tracker = buildTracker()
    const close = primary([{ type: 'rate_limit_event', rate_limit_info: { status: 'rejected' } }], preflight ? 100 : 50)
    const decision = { approved: true, issues: [] }
    vi.mocked(runLocalCodex).mockResolvedValueOnce({
      output: decision,
      sessionId: 'codex:test',
      turns: 1,
      tokenUsage: { inputTokens: 1, outputTokens: 1, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 },
    })
    const result = await buildRuntime(tracker).run(structuredReviewerDefinition, { prompt: 'review', workspacePath: '/repo' })
    expect(result.output).toEqual(decision)
    expect(close).toHaveBeenCalledOnce()
    expect(tracker.fail).toHaveBeenCalledOnce()
    expect(tracker.start.mock.calls.map(([props]) => props.provider)).toEqual(['anthropic', 'codex'])
    expect(tracker.start.mock.calls.map(([props]) => props.metadata.fallbackReason)).toEqual([undefined, 'claude_quota_exhausted'])
    expect(tracker.start.mock.calls[1][0].metadata.modelDecision).toEqual(tracker.start.mock.calls[0][0].metadata.modelDecision)
    expect(tracker.start.mock.calls[0][0].metadata.modelDecision).toMatchObject({ policy: 'complexity', reason: expect.any(String) })
    expect(query).toHaveBeenCalledTimes(1)
    expect(runLocalCodex).toHaveBeenCalledWith(
      structuredReviewerDefinition,
      expect.objectContaining({ prompt: 'review', workspace: '/repo', model: 'codex-test', home: undefined }),
    )
  })

  it('uses the Codex economy override for a research session', async () => {
    vi.stubEnv('AGENT_CODEX_ECONOMY_MODEL', 'codex-economico')
    vi.mocked(runLocalCodex).mockResolvedValueOnce({
      output: 'ok',
      sessionId: 'codex:test',
      turns: 1,
      tokenUsage: { inputTokens: 1, outputTokens: 1, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 },
    })
    await buildRuntime().run({ ...reviewerDefinition, economyModel: true }, { prompt: 'pesquisa', sessionId: 'codex:test' })
    expect(runLocalCodex).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ model: 'codex-economico' }))
  })

  it('continues on Claude when the plan is approaching its limit', async () => {
    primary([{ type: 'rate_limit_event', rate_limit_info: { status: 'allowed_warning' } }, buildResultMessage({ subtype: 'success', result: 'ok' })], 99)
    expect((await buildRuntime().run(reviewerDefinition, { prompt: 'p' })).output).toBe('ok')
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('does not send a work request to the personal Codex login', async () => {
    vi.stubEnv('AGENT_WORK_CLAUDE_CONFIG_DIR', '/work')
    mockSdkStream([{ type: 'assistant', error: 'rate_limit', message: { content: [] } }])
    await expect(asWorkReviewer(buildRuntime())).rejects.toThrow('usage limit')
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('ends the attempt when the fallback also rejects the request', async () => {
    primary([buildResultMessage({ subtype: 'success', is_error: true, api_error_status: 429, result: 'rate limited' })], 30)
    vi.mocked(runLocalCodex).mockRejectedValueOnce(new Error('Codex usage limit reached'))
    await expect(buildRuntime().run(reviewerDefinition, { prompt: 'p' })).rejects.toBeInstanceOf(AgentUsageLimitError)
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('does not replay a tool or treat an authentication failure as quota exhaustion', async () => {
    primary(
      [
        { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write' }] } },
        { type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt: 1_800_000_000 } },
      ],
      10,
    )
    const usageLimitError = await buildRuntime()
      .run(reviewerDefinition, { prompt: 'p' })
      .catch((error: unknown) => error)
    expect(usageLimitError).toBeInstanceOf(AgentUsageLimitError)
    expect((usageLimitError as AgentUsageLimitError).resetsAt).toEqual(new Date(1_800_000_000_000))
    primary([buildResultMessage({ subtype: 'success', is_error: true, result: 'Authentication failed' })], 10)
    await expect(buildRuntime().run(reviewerDefinition, { prompt: 'p' })).rejects.toThrow('Authentication failed')
    expect(query).toHaveBeenCalledTimes(2)
  })
})

it.each([AgentRoleEnum.DEVELOPER, AgentRoleEnum.DOCUMENTATION])(
  'refuses %s writes without a confirmed project card before invoking the provider',
  async (role) => {
    const tracker = buildTracker()
    await expect(
      buildRuntime(tracker).run({ ...reviewerDefinition, role, allowedTools: AgentToolPresets.CODE_WRITE }, { prompt: 'approved', taskId: 'task-1' }),
    ).rejects.toThrow('Trello')
    expect(tracker.start).not.toHaveBeenCalled()
  },
)

describe('ClaudeAgentSdkRuntime token optimization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('AGENT_WORK_PROJECTS', 'orbita')
  })

  afterEach(() => vi.unstubAllEnvs())

  it('should preserve protection and track interruptions without effort as before when the meter and the effort policy are off', async () => {
    vi.stubEnv('AGENT_TOKEN_METER', 'false')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run(reviewerDefinition, { prompt: 'p' })

    const queryOptions = findQueryOptions()
    expect(Object.keys(queryOptions.hooks ?? {})).toEqual(['PreToolUse', 'PostToolUseFailure'])
    expect(queryOptions.hooks?.PreToolUse?.map(({ matcher }) => matcher)).not.toContain('Read')
    expect(queryOptions).not.toHaveProperty('effort')
  })

  it('should register the meter after the safety hooks and record its summary when the execution completes', async () => {
    const agentExecutionTracker = buildTracker()
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime(agentExecutionTracker).run(reviewerDefinition, { prompt: 'p' })

    const queryOptions = findQueryOptions()
    expect(queryOptions.hooks?.PostToolUse).toHaveLength(1)
    expect(queryOptions.hooks?.PreCompact).toHaveLength(1)
    expect(queryOptions.hooks?.PreToolUse?.at(-1)?.matcher).toBe('Read')
    const metrics = (agentExecutionTracker.complete.mock.calls as unknown as [unknown, { metadata: Record<string, unknown> }][])[0][1]
    expect(metrics.metadata.toolOutput).toMatchObject({ estimated: true, calls: 0, readGate: { mode: 'observe' }, bashTrim: { mode: 'observe' } })
  })

  it('should only measure on the unrestricted owner turn, without the read gate', async () => {
    vi.stubEnv('AGENT_TOKEN_READ_GATE', 'on')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run({ ...reviewerDefinition, name: 'machine-operator', role: AgentRoleEnum.MACHINE_OPERATOR, unrestricted: true }, { prompt: 'p' })

    const queryOptions = findQueryOptions()
    expect(queryOptions.hooks?.PreToolUse?.map(({ matcher }) => matcher)).toEqual(['mcp__.*'])
    expect(queryOptions.hooks?.PostToolUse).toHaveLength(1)
  })

  it('should send low effort to the finalizer when the effort policy is by role', async () => {
    vi.stubEnv('AGENT_EFFORT_POLICY', 'by_role')
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntime().run({ ...reviewerDefinition, name: 'finalizer', role: AgentRoleEnum.FINALIZER }, { prompt: 'p' })

    expect(findQueryOptions().effort).toBe('low')
  })
})

describe('ClaudeAgentSdkRuntime provided tools', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('AGENT_WORK_PROJECTS', 'orbita')
  })

  afterEach(() => vi.unstubAllEnvs())

  function buildRegistry(requests: unknown[]): AgentToolProviderRegistry {
    const registry = new AgentToolProviderRegistry()
    registry.register({
      buildTools: (agentToolRequest) => {
        requests.push(agentToolRequest)
        return [{ name: 'pedir_ao_hermes', description: 'hermes', input: {}, handle: async () => 'ok' }]
      },
    })
    return registry
  }

  function buildRuntimeWith(registry: AgentToolProviderRegistry): ClaudeAgentSdkRuntime {
    return new ClaudeAgentSdkRuntime(
      buildTracker() as unknown as AgentExecutionTrackerService,
      new AgentContextComposerService({ findManyByIds: async () => [] } satisfies AgentKnowledgePort),
      registry,
    )
  }

  it('should give any agent the registered tools with its account and folder', async () => {
    const requests: unknown[] = []
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntimeWith(buildRegistry(requests)).run(reviewerDefinition, { prompt: 'p', workspacePath: '/repo' })

    expect(findQueryOptions().allowedTools).toContain('mcp__agent-tools__pedir_ao_hermes')
    expect(requests[0]).toMatchObject({ agentRole: reviewerDefinition.role, workspacePath: '/repo', account: 'personal', canRead: true })
  })

  it('should not give the registered tools to a helper agent', async () => {
    const requests: unknown[] = []
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await buildRuntimeWith(buildRegistry(requests)).run(
      { ...reviewerDefinition, name: 'bulk-reader', role: AgentRoleEnum.BULK_READER },
      { prompt: 'p', workspacePath: '/repo' },
    )

    expect(requests).toEqual([])
    expect(findQueryOptions().allowedTools).not.toContain('mcp__agent-tools__pedir_ao_hermes')
  })
})

describe('ClaudeAgentSdkRuntime project settings and images', () => {
  const projectPath = mkdtempSync(path.join(tmpdir(), 'native-project-'))
  mkdirSync(path.join(projectPath, '.claude', 'skills', 'marca'), { recursive: true })
  writeFileSync(path.join(projectPath, '.claude', 'skills', 'marca', 'SKILL.md'), '---\nname: marca\n---\n')
  const policy = {
    slug: 'contexty',
    professional: false,
    confidential: false,
    operation: Operation.Development,
    complexity: 'medium' as const,
    approved: true,
    repositories: [],
  }
  const scope = { taskId: 't', projectId: 'p', trelloCardId: 'c', projectAgents: ['developer'], policy }
  const developer = { ...reviewerDefinition, name: 'developer', role: AgentRoleEnum.DEVELOPER }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('AGENT_NATIVE_PROJECTS', 'contexty')
    vi.stubEnv('AGENT_CODEX_MODEL', 'codex-test')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('should load the project .claude folder and its skills when the project is listed', async () => {
    const agentExecutionTracker = buildTracker()
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await CorrelationContext.run(scope, () => buildRuntime(agentExecutionTracker).run(developer, { taskId: 't', workspacePath: projectPath, prompt: 'p' }))

    const queryOptions = findQueryOptions()
    expect(queryOptions.settingSources).toEqual(['project'])
    expect(queryOptions.skills).toEqual(['marca'])
    expect(queryOptions.tools).toContain('Skill')
    expect((queryOptions.settings as { claudeMdExcludes: string[] }).claudeMdExcludes).toContain(path.join(path.dirname(projectPath), 'CLAUDE.md'))
    expect(agentExecutionTracker.start.mock.calls[0][0].metadata.projectSettings).toBe(true)
  })

  it.each([
    ['the project is not listed', { ...scope, policy: { ...policy, slug: 'outro' } }, developer],
    [
      'the agent is the Finalizer',
      { ...scope, projectAgents: ['developer', 'finalizer'] },
      { ...reviewerDefinition, name: 'finalizer', role: AgentRoleEnum.FINALIZER, allowedTools: [] },
    ],
  ])('should keep the NOUS isolation when %s', async (_reason, correlation, definition) => {
    mockSdkStream([buildResultMessage({ subtype: 'success', result: 'ok' })])

    await CorrelationContext.run(correlation, () => buildRuntime().run(definition, { taskId: 't', workspacePath: projectPath, prompt: 'p' }))

    expect(findQueryOptions().settingSources).toEqual([])
    expect(findQueryOptions()).not.toHaveProperty('settings')
  })

  it('should give the visual piece no registry tools, like Hermes', async () => {
    const registry = new AgentToolProviderRegistry()
    registry.register({ buildTools: () => [{ name: 'pedir_ao_hermes' }] } as never)
    vi.mocked(runLocalCodex).mockResolvedValueOnce({
      output: 'ok',
      sessionId: 'codex:img',
      turns: 1,
      tokenUsage: { inputTokens: 1, outputTokens: 1, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 },
    })
    const runtime = new ClaudeAgentSdkRuntime(
      buildTracker() as unknown as AgentExecutionTrackerService,
      new AgentContextComposerService({ findManyByIds: async () => [] }),
      registry,
    )

    await CorrelationContext.run(scope, () => runtime.run({ ...developer, generatesImages: true }, { taskId: 't', workspacePath: projectPath, prompt: 'arte' }))

    expect(vi.mocked(runLocalCodex).mock.calls[0][0].customTools ?? []).toEqual([])
  })

  it('should run a visual piece on Codex with image generation and return the generated files', async () => {
    vi.mocked(runLocalCodex).mockResolvedValueOnce({
      output: 'ok',
      sessionId: 'codex:img',
      turns: 1,
      tokenUsage: { inputTokens: 1, outputTokens: 1, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 },
      generatedFiles: ['/x/imagem-1.png'],
    })

    const result = await CorrelationContext.run(scope, () =>
      buildRuntime().run({ ...developer, generatesImages: true }, { taskId: 't', workspacePath: projectPath, prompt: 'arte' }),
    )

    expect(query).not.toHaveBeenCalled()
    expect(runLocalCodex).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        model: 'codex-test',
        nativeProject: true,
        imagesDirectory: expect.stringContaining(path.join('storage', 'documents', 'generated')),
      }),
    )
    expect(result.generatedFiles).toEqual(['/x/imagem-1.png'])
  })

  it('should pause a visual piece until the Codex reset time when the quota is exhausted', async () => {
    vi.mocked(runLocalCodex).mockRejectedValueOnce(new Error("You've hit your usage limit. Upgrade to Pro or try again at 4:09 AM."))

    const usageLimitError = await CorrelationContext.run(scope, () =>
      buildRuntime().run({ ...developer, generatesImages: true }, { taskId: 't', workspacePath: projectPath, prompt: 'arte' }),
    ).catch((error: unknown) => error)

    expect(usageLimitError).toBeInstanceOf(AgentUsageLimitError)
    expect((usageLimitError as AgentUsageLimitError).resetsAt?.getHours()).toBe(4)
    expect((usageLimitError as AgentUsageLimitError).resetsAt?.getMinutes()).toBe(9)
  })

  it('should keep Codex in an empty folder when the project is not listed', async () => {
    vi.stubEnv('AGENT_NATIVE_PROJECTS', 'outro')
    vi.mocked(runLocalCodex).mockResolvedValueOnce({
      output: 'ok',
      sessionId: 'codex:img',
      turns: 1,
      tokenUsage: { inputTokens: 1, outputTokens: 1, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 },
    })

    await CorrelationContext.run(scope, () =>
      buildRuntime().run({ ...developer, generatesImages: true }, { taskId: 't', workspacePath: projectPath, prompt: 'arte' }),
    )

    expect(runLocalCodex).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ nativeProject: false }))
  })
})
