import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { HookCallback, HookInput, HookJSONOutput } from '@anthropic-ai/claude-agent-sdk'
import { trimCommandOutput } from './command-output.trimmer.js'
import { buildFileOutline } from './file-outline.builder.js'
import { TokenOptimizationEnvironmentType, TokenOptimizationModeEnum, EffortPolicyEnum } from './token-optimization-environment.schema.js'
import { buildTokenOptimizationHooks, TokenOptimizationContextType } from './token-optimization.hooks.js'
import { ToolOutputMeter } from './tool-output.meter.js'

type ModesType = Partial<Pick<TokenOptimizationEnvironmentType, 'AGENT_TOKEN_READ_GATE' | 'AGENT_TOKEN_BASH_TRIM' | 'AGENT_TOKEN_REPEAT_READ'>>

let workspace: string

function buildContext(modes: ModesType = {}, measureOnly = false): TokenOptimizationContextType {
  const environment: TokenOptimizationEnvironmentType = {
    AGENT_TOKEN_METER: true,
    AGENT_TOKEN_READ_GATE: TokenOptimizationModeEnum.ON,
    AGENT_TOKEN_READ_MAX_LINES: 350,
    AGENT_TOKEN_READ_GATE_EXEMPT: '.md',
    AGENT_TOKEN_BASH_TRIM: TokenOptimizationModeEnum.ON,
    AGENT_TOKEN_BASH_MAX_LINES: 200,
    AGENT_TOKEN_REPEAT_READ: TokenOptimizationModeEnum.ON,
    AGENT_TOKEN_OUTPUTS_PATH: path.join(workspace, 'outputs'),
    AGENT_EFFORT_POLICY: EffortPolicyEnum.OFF,
    AGENT_BULK_READER_DELEGATE: false,
    ...modes,
  }
  const meter = new ToolOutputMeter({
    readGate: environment.AGENT_TOKEN_READ_GATE,
    bashTrim: environment.AGENT_TOKEN_BASH_TRIM,
    repeatRead: environment.AGENT_TOKEN_REPEAT_READ,
  })
  return { meter, environment, executionId: 'exec-1', measureOnly }
}

function findCallback(context: TokenOptimizationContextType, event: 'PreToolUse' | 'PostToolUse' | 'PreCompact'): HookCallback | undefined {
  return buildTokenOptimizationHooks(context)[event]?.[0]?.hooks[0]
}

function runHook(callback: HookCallback | undefined, hookInput: Record<string, unknown>): Promise<HookJSONOutput> {
  return callback!({ session_id: 's', transcript_path: '', cwd: workspace, ...hookInput } as unknown as HookInput, undefined, {
    signal: new AbortController().signal,
  })
}

function buildLines(count: number, line = (index: number) => `line ${index}`): string {
  return Array.from({ length: count }, (_, index) => line(index + 1)).join('\n')
}

function readHookOutput(hookJsonOutput: HookJSONOutput): Record<string, unknown> | undefined {
  return (hookJsonOutput as { hookSpecificOutput?: Record<string, unknown> }).hookSpecificOutput
}

beforeEach(async () => {
  workspace = await mkdtemp(path.join(os.tmpdir(), 'token-hooks-'))
})

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true })
})

describe('read gate', () => {
  it.each([
    [350, undefined],
    [351, 'deny'],
  ])('should decide %s lines as %s when the whole file is read', async (lineCount, decision) => {
    await writeFile(path.join(workspace, 'big.ts'), buildLines(lineCount))
    const context = buildContext()

    const hookJsonOutput = await runHook(findCallback(context, 'PreToolUse'), {
      hook_event_name: 'PreToolUse',
      tool_name: 'Read',
      tool_input: { file_path: 'big.ts' },
    })

    expect(readHookOutput(hookJsonOutput)?.permissionDecision).toBe(decision)
  })

  it('should list the file symbols with their lines when the read is denied', async () => {
    await writeFile(
      path.join(workspace, 'service.ts'),
      ['export class OrderService {', '  async createOrder(input: string): Promise<void> {', ...buildLines(400).split('\n'), '}'].join('\n'),
    )
    const context = buildContext()

    const hookJsonOutput = await runHook(findCallback(context, 'PreToolUse'), {
      hook_event_name: 'PreToolUse',
      tool_name: 'Read',
      tool_input: { file_path: 'service.ts' },
    })

    const reason = String(readHookOutput(hookJsonOutput)?.permissionDecisionReason)
    expect(reason).toContain('1: export class OrderService')
    expect(reason).toContain('2: async createOrder(input: string): Promise<void>')
  })

  it.each([
    ['a ranged read', { file_path: 'big.ts', offset: 10, limit: 50 }],
    ['an exempt suffix', { file_path: 'notes.md' }],
    ['a missing file', { file_path: 'missing.ts' }],
  ])('should let %s through', async (_case, toolInput) => {
    await writeFile(path.join(workspace, 'big.ts'), buildLines(900))
    await writeFile(path.join(workspace, 'notes.md'), buildLines(900))
    const context = buildContext()

    const hookJsonOutput = await runHook(findCallback(context, 'PreToolUse'), { hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: toolInput })

    expect(hookJsonOutput).toEqual({})
  })

  it('should only count the read it would deny when the gate observes', async () => {
    await writeFile(path.join(workspace, 'big.ts'), buildLines(900))
    const context = buildContext({ AGENT_TOKEN_READ_GATE: TokenOptimizationModeEnum.OBSERVE })

    const hookJsonOutput = await runHook(findCallback(context, 'PreToolUse'), {
      hook_event_name: 'PreToolUse',
      tool_name: 'Read',
      tool_input: { file_path: 'big.ts' },
    })

    expect(hookJsonOutput).toEqual({})
    expect(context.meter.buildSummary().readGate).toEqual({ mode: 'observe', overLimit: 1, denied: 0 })
  })

  it('should not register the gate on the unrestricted owner turn', () => {
    expect(buildTokenOptimizationHooks(buildContext({}, true)).PreToolUse).toEqual([])
  })
})

describe('bash output trim', () => {
  const longOutput = buildLines(1000, (index) => (index === 500 ? 'FAIL src/order.spec.ts > should save' : `ok ${index}`))

  it('should keep head, tail and error lines and save the full output when the trim is on', async () => {
    const context = buildContext()

    const hookJsonOutput = await runHook(findCallback(context, 'PostToolUse'), {
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_use_id: 'toolu_1',
      tool_input: { command: 'npm test' },
      tool_response: { stdout: longOutput, stderr: '', interrupted: false },
    })

    const updated = readHookOutput(hookJsonOutput)?.updatedToolOutput as { stdout: string; interrupted: boolean }
    expect(updated.interrupted).toBe(false)
    expect(updated.stdout).toContain('ok 1\n')
    expect(updated.stdout).toContain('ok 1000')
    expect(updated.stdout).toContain('FAIL src/order.spec.ts > should save')
    expect(updated.stdout.split('\n').length).toBeLessThan(220)
    const fullOutputPath = path.join(workspace, 'outputs', 'exec-1', 'toolu_1.log')
    expect(updated.stdout).toContain(fullOutputPath)
    expect(await readFile(fullOutputPath, 'utf8')).toBe(longOutput)
    expect(context.meter.buildSummary().bashTrim).toMatchObject({ trimmed: 1, overLimit: 1 })
  })

  it('should leave the output unchanged and record the would-be saving when the trim observes', async () => {
    const context = buildContext({ AGENT_TOKEN_BASH_TRIM: TokenOptimizationModeEnum.OBSERVE })

    const hookJsonOutput = await runHook(findCallback(context, 'PostToolUse'), {
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_use_id: 'toolu_1',
      tool_input: {},
      tool_response: { stdout: longOutput, stderr: '', interrupted: false },
    })

    expect(hookJsonOutput).toEqual({})
    const bashTrim = context.meter.buildSummary().bashTrim
    expect(bashTrim.trimmed).toBe(0)
    expect(bashTrim.estimatedTokensSaved).toBeGreaterThan(0)
  })

  it('should leave short output unchanged', async () => {
    const context = buildContext()

    const hookJsonOutput = await runHook(findCallback(context, 'PostToolUse'), {
      hook_event_name: 'PostToolUse',
      tool_name: 'Bash',
      tool_use_id: 'toolu_1',
      tool_input: {},
      tool_response: { stdout: buildLines(200), stderr: '', interrupted: false },
    })

    expect(hookJsonOutput).toEqual({})
  })
})

describe('repeat read', () => {
  function buildReadInput(content: string) {
    return {
      hook_event_name: 'PostToolUse',
      tool_name: 'Read',
      tool_use_id: 'toolu_r',
      tool_input: { file_path: '/repo/a.ts' },
      tool_response: { type: 'text', file: { filePath: '/repo/a.ts', content, numLines: 1, startLine: 1, totalLines: 1 } },
    }
  }

  it('should replace an unchanged reread once and give the content back on the next try', async () => {
    const context = buildContext()
    const callback = findCallback(context, 'PostToolUse')

    const first = await runHook(callback, buildReadInput('const a = 1'))
    const second = await runHook(callback, buildReadInput('const a = 1'))
    const third = await runHook(callback, buildReadInput('const a = 1'))

    expect(first).toEqual({})
    const updated = readHookOutput(second)?.updatedToolOutput as { file: { content: string; filePath: string } }
    expect(updated.file.filePath).toBe('/repo/a.ts')
    expect(updated.file.content).toContain('Conteúdo idêntico')
    expect(third).toEqual({})
  })

  it('should give the content when the file changed', async () => {
    const context = buildContext()
    const callback = findCallback(context, 'PostToolUse')

    await runHook(callback, buildReadInput('const a = 1'))
    const changed = await runHook(callback, buildReadInput('const a = 2'))

    expect(changed).toEqual({})
  })

  it('should forget earlier reads after a compaction', async () => {
    const context = buildContext()
    const callback = findCallback(context, 'PostToolUse')

    await runHook(callback, buildReadInput('const a = 1'))
    await runHook(findCallback(context, 'PreCompact'), { hook_event_name: 'PreCompact', trigger: 'auto', custom_instructions: null })
    const afterCompaction = await runHook(callback, buildReadInput('const a = 1'))

    expect(afterCompaction).toEqual({})
    expect(context.meter.buildSummary().compactions).toBe(1)
  })

  it('should only measure on the unrestricted owner turn', async () => {
    const context = buildContext({}, true)
    const callback = findCallback(context, 'PostToolUse')

    await runHook(callback, buildReadInput('const a = 1'))
    const second = await runHook(callback, buildReadInput('const a = 1'))

    expect(second).toEqual({})
    expect(context.meter.buildSummary().reads.repeated).toBe(1)
  })
})

describe('tool output meter', () => {
  it('should sum size per tool without keeping content or paths', async () => {
    const context = buildContext()
    const callback = findCallback(context, 'PostToolUse')

    await runHook(callback, {
      hook_event_name: 'PostToolUse',
      tool_name: 'Grep',
      tool_use_id: 'g',
      tool_input: {},
      tool_response: 'src/secret-name.ts:1:match',
    })
    await runHook(callback, {
      hook_event_name: 'PostToolUse',
      tool_name: 'mcp__arxiv__search',
      tool_use_id: 'm',
      tool_input: {},
      tool_response: { content: 'x' },
    })

    const summary = context.meter.buildSummary()
    expect(summary.calls).toBe(2)
    expect(summary.byTool.Grep).toMatchObject({ calls: 1, lines: 1 })
    expect(summary.byTool.mcp__arxiv__search.calls).toBe(1)
    expect(JSON.stringify(summary)).not.toContain('secret-name')
  })

  it('should fail open and count the failure when a hook throws', async () => {
    const context = buildContext()
    vi.spyOn(context.meter, 'recordToolOutput').mockImplementation(() => {
      throw new Error('boom')
    })

    const hookJsonOutput = await runHook(findCallback(context, 'PostToolUse'), {
      hook_event_name: 'PostToolUse',
      tool_name: 'Grep',
      tool_use_id: 'g',
      tool_input: {},
      tool_response: 'x',
    })

    expect(hookJsonOutput).toEqual({})
    expect(context.meter.buildSummary().hookFailures).toBe(1)
  })
})

describe('trimCommandOutput', () => {
  it('should cap error lines and say how many were left out', () => {
    const output = buildLines(2000, (index) => (index > 100 && index < 1500 ? `Error: case ${index}` : `ok ${index}`))

    const trimmed = trimCommandOutput(output, 200)

    expect(trimmed?.text).toContain('não mostradas')
    expect(trimmed!.text.split('\n').length).toBeLessThanOrEqual(203)
  })
})

describe('buildFileOutline', () => {
  it('should list only headings in markdown', () => {
    expect(buildFileOutline('# Title\ntext\n## Section', 'doc.md')).toEqual(['1: # Title', '3: ## Section'])
  })

  it('should skip control flow lines', () => {
    expect(buildFileOutline('function run() {\n  if (x) {\n  return y(\n}', 'a.ts')).toEqual(['1: function run() '.trimEnd()])
  })
})
