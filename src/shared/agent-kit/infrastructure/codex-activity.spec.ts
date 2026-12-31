import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { ReviewerDefinition } from '../../../modules/agents/reviewer/reviewer.definition.js'
import { openCodexServer } from './codex-app-server.js'
import { runLocalCodex } from './codex-local.runtime.js'
import { activity } from '../domain/activity.js'
vi.mock('./codex-app-server.js', () => ({ openCodexServer: vi.fn() }))
it('observes dynamic tool calls exactly once, including rejected edits', async () => {
  const workspace = await mkdtemp(tmpdir() + '/activity-')
  try {
    await mkdir(workspace + '/src')
    await writeFile(workspace + '/src/main.ts', 'return false')
    const messages = [
      ...['Read', 'Edit', 'Edit'].map((tool, i) => ({
        id: i,
        method: 'item/tool/call',
        params: { callId: String(i), tool, arguments: { path: 'src/main.ts', before: 'return false', after: 'return true' } },
      })),
      { method: 'item/started', params: { item: { type: 'commandExecution', id: 'cmd', command: 'npm test', status: 'inProgress' } } },
      { method: 'item/commandExecution/outputDelta', params: { itemId: 'cmd', delta: 'token=sec' } },
      { method: 'item/commandExecution/outputDelta', params: { itemId: 'cmd', delta: 'ret\nTests 2 passed\npartial' } },
      {
        method: 'item/completed',
        params: { item: { type: 'commandExecution', id: 'cmd', command: 'npm test', aggregatedOutput: 'Tests 3 passed', exitCode: 0, status: 'completed' } },
      },
      { method: 'item/completed', params: { item: { type: 'agentMessage', text: 'ok' } } },
      { method: 'turn/completed', params: { turn: { status: 'completed' } } },
    ]
    vi.mocked(openCodexServer).mockReturnValue({
      send: vi.fn(),
      close: vi.fn(),
      request: async () => ({ config: {}, thread: { id: 't' }, model: 'lab' }),
      next: async () => {
        const msg = messages.shift()!
        return { ...msg, params: { ...msg.params, threadId: 't' } }
      },
    })
    const events: ReturnType<typeof activity>[] = []
    await runLocalCodex(
      { ...ReviewerDefinition, outputSchema: undefined, allowedTools: ['Read', 'Edit'], mcpServers: [], skills: [] },
      {
        workspace,
        skillsRoot: workspace,
        prompt: '',
        instructions: '',
        mcpEnvironment: {} as Parameters<typeof runLocalCodex>[1]['mcpEnvironment'],
        onTool: vi.fn(),
        onSession: vi.fn(),
        observe: (o) => events.push(activity(o)),
      },
    )
    expect(events.map((e) => e.phase)).toEqual([
      'requested',
      'running',
      'success',
      'requested',
      'running',
      'success',
      'requested',
      'running',
      'failed',
      'running',
      'output',
      'success',
    ])
    expect(events.at(-2)?.details.result).toBe('Tests 2 passed')
    expect(await readFile(workspace + '/src/main.ts', 'utf8')).toBe('return true')
    expect(events.at(-1)?.details.result).toBe('Tests 3 passed')
  } finally {
    await rm(workspace, { recursive: true, force: true })
  }
})

import { codexActivity } from './codex-activity.js'
it('limits patch evidence to successful safe changes and preserves terminal phases', () => {
  const events: ReturnType<typeof activity>[] = []
  const notify = codexActivity((e) => events.push(activity(e)))
  for (const status of ['completed', 'failed', 'interrupted']) {
    notify('item/completed', {
      item: { id: status, type: 'fileChange', status, changes: [{ path: 'src/main.ts', diff: '@@ -1 +1 @@\n-return false\n+return true\n' }] },
    })
  }
  expect(events.map((e) => e.phase)).toEqual(['success', 'failed', 'canceled'])
  expect(events.map((e) => e.details.diff)).toEqual(['-return false\n+return true', undefined, undefined])
})
