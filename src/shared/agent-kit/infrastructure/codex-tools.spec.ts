import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { ValidationDefinition } from '../../../modules/agents/developer/developer.definition.js'
import { ReviewerDefinition } from '../../../modules/agents/reviewer/reviewer.definition.js'
import { AgentToolPresets } from '../domain/agent-tool.js'
import { makeCodexTools } from './codex-tools.js'
import { SECRET_PATH_EXCLUDE_GLOBS } from './secret-file.hook.js'

vi.mock('node:child_process', () => ({ execFile: vi.fn() }))

const codeWriteDefinition = { ...ReviewerDefinition, allowedTools: [...AgentToolPresets.CODE_WRITE], skills: undefined }

function mockExecFileOutput(stdout: string) {
  vi.mocked(execFile).mockImplementation(((...execFileArgs: unknown[]) => {
    const callback = execFileArgs.at(-1) as (error: Error | null, output: { stdout: string; stderr: string }) => void
    callback(null, { stdout, stderr: '' })
  }) as unknown as typeof execFile)
}

function findExecFileArgs(): string[] {
  return vi.mocked(execFile).mock.calls[0][1] as unknown as string[]
}

describe('makeCodexTools', () => {
  let workspaceRoot: string

  beforeEach(async () => {
    workspaceRoot = await realpath(await mkdtemp(path.join(os.tmpdir(), 'codex-tools-')))
  })

  afterEach(async () => {
    vi.mocked(execFile).mockReset()
    await rm(workspaceRoot, { recursive: true, force: true })
  })

  function buildTools(definition: Parameters<typeof makeCodexTools>[0] = codeWriteDefinition) {
    return makeCodexTools(definition, workspaceRoot, workspaceRoot)
  }

  it.each([
    ['Read', { path: '.env' }],
    ['Write', { path: '.env.local', content: 'x' }],
    ['Edit', { path: 'certs/a.pem', before: 'a', after: 'b' }],
    ['Read', { path: 'nested/../.ssh/config' }],
  ])('should reject %s when the path is protected', async (toolName, toolArgs) => {
    const tools = buildTools()

    await expect(tools.get(toolName)!.call(toolArgs)).rejects.toThrow('protected file')
  })

  it('should write only inside the validation folders when the definition limits writes to them', async () => {
    const tools = buildTools(ValidationDefinition)

    await tools.get('Write')!.call({ path: 'docs/validacao/nous-013.md', content: 'relatório' })

    await expect(realpath(path.join(workspaceRoot, 'docs/validacao/nous-013.md'))).resolves.toBeDefined()
    expect(() => tools.get('Write')!.call({ path: 'src/a.ts', content: 'x' })).toThrow('outside the allowed folders')
    expect(() => tools.get('Write')!.call({ path: 'docs/validacao/../../src/a.ts', content: 'x' })).toThrow('outside the allowed folders')
  })

  it('should not create the file when Write targets a protected path', async () => {
    const tools = buildTools()

    await tools
      .get('Write')!
      .call({ path: '.env.local', content: 'x' })
      .catch(() => undefined)

    await expect(realpath(path.join(workspaceRoot, '.env.local'))).rejects.toThrow()
  })

  it.each(['.env.example', 'src/a.ts'])('should read "%s" when the path is a common file', async (fileName) => {
    await mkdir(path.join(workspaceRoot, 'src'), { recursive: true })
    await writeFile(path.join(workspaceRoot, fileName), 'FAKE_VALUE=placeholder')
    const tools = buildTools()

    const fileContent = await tools.get('Read')!.call({ path: fileName })

    expect(fileContent).toBe('FAKE_VALUE=placeholder')
  })

  it('should reject Glob without running rg when the pattern targets protected files', async () => {
    const tools = buildTools()

    await expect(tools.get('Glob')!.call({ pattern: '**/.env*' })).rejects.toThrow('protected file')
    expect(execFile).not.toHaveBeenCalled()
  })

  it('should exclude and filter protected paths when Glob lists files', async () => {
    mockExecFileOutput('./src/a.ts\n./.ssh/id_rsa\n')
    const tools = buildTools()

    const globOutput = await tools.get('Glob')!.call({ pattern: '**/*' })

    expect(globOutput).toBe('./src/a.ts\n')
    const rgArgs = findExecFileArgs()
    expect(rgArgs).toContain('--hidden')
    for (const excludeGlob of SECRET_PATH_EXCLUDE_GLOBS) expect(rgArgs.join('\n')).toContain(`-g\n${excludeGlob}`)
  })

  it('should filter protected paths and restore ":" when Grep returns matches', async () => {
    mockExecFileOutput('./src/a.ts\u00001:const a = 1\n./.env\u00002:FAKE=placeholder\n')
    const tools = buildTools()

    const grepOutput = await tools.get('Grep')!.call({ pattern: 'a' })

    expect(grepOutput).toBe('./src/a.ts:1:const a = 1\n')
    const rgArgs = findExecFileArgs()
    expect(rgArgs).toEqual(expect.arrayContaining(['--with-filename', '--null', '--hidden', ...SECRET_PATH_EXCLUDE_GLOBS]))
  })

  it.each(['git commit', 'git push', 'git diff --output=x', 'git checkout .', 'npm test'])(
    'should reject "%s" when GitCommand receives a command outside the read-only list',
    async (command) => {
      const tools = buildTools(ReviewerDefinition)

      await expect(async () => tools.get('GitCommand')!.call({ command })).rejects.toThrow()
      expect(execFile).not.toHaveBeenCalled()
    },
  )

  it('should run git diff read-only inside bwrap when GitCommand receives an allowed command', async () => {
    mockExecFileOutput('diff output')
    const tools = buildTools(ReviewerDefinition)

    const gitOutput = await tools.get('GitCommand')!.call({ command: 'git diff' })

    expect(gitOutput).toBe('diff output')
    expect(vi.mocked(execFile).mock.calls[0][0]).toBe('bwrap')
    const bwrapArgs = findExecFileArgs().join(' ')
    expect(bwrapArgs).toContain(`--ro-bind ${workspaceRoot} /workspace`)
    expect(bwrapArgs).not.toContain(`--bind ${workspaceRoot}`)
    expect(bwrapArgs).toContain('--setenv GIT_PAGER cat')
    expect(bwrapArgs).toContain('--setenv GIT_OPTIONAL_LOCKS 0')
    expect(bwrapArgs).toContain('git --no-pager')
    expect(bwrapArgs).toMatch(/ diff --no-ext-diff$/)
    expect(vi.mocked(execFile).mock.calls[0][2]).toMatchObject({ timeout: 30000, maxBuffer: 1024 * 1024 })
  })

  it('should return a short message without the process output when git fails', async () => {
    vi.mocked(execFile).mockImplementation(((...execFileArgs: unknown[]) => {
      const callback = execFileArgs.at(-1) as (error: Error) => void
      callback(Object.assign(new Error('fatal: not a git repository'), { stderr: 'fatal: not a git repository' }))
    }) as unknown as typeof execFile)
    const tools = buildTools(ReviewerDefinition)

    await expect(tools.get('GitCommand')!.call({ command: 'git status' })).rejects.toThrow('git failed or this workspace is not a git repository')
  })

  it('should report RunCommand results from the exit code and mark an interrupted run as not verified', async () => {
    mockExecFileOutput('Tests 3 passed')
    const tools = buildTools(ReviewerDefinition)
    expect(await tools.get('RunCommand')!.call({ command: 'npm test' })).toBe('[comando terminou com código 0]\nTests 3 passed')
    vi.mocked(execFile).mockImplementation(((...execFileArgs: unknown[]) => {
      const callback = execFileArgs.at(-1) as (error: Error) => void
      callback(Object.assign(new Error('stdout maxBuffer length exceeded'), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', stdout: 'Tests 3 passed' }))
    }) as unknown as typeof execFile)
    await expect(tools.get('RunCommand')!.call({ command: 'npm test' })).rejects.toThrow(/^\[resultado NÃO verificado/)
  })

  it('should not register GitCommand when the definition declares no git rule', () => {
    const tools = buildTools()

    expect(tools.has('GitCommand')).toBe(false)
  })

  it('should keep RunCommand limited to npm scripts when the definition declares git rules', () => {
    const tools = buildTools(ReviewerDefinition)

    expect(JSON.stringify(tools.get('RunCommand')!.spec.inputSchema)).not.toContain('git')
  })

  it('should return the image itself when ViewImage opens a picture inside the workspace', async () => {
    await writeFile(path.join(workspaceRoot, 'story.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))

    const result = await buildTools().get('ViewImage')!.call({ path: 'story.png' })

    expect(result).toEqual({ kind: 'image', imageUrl: 'data:image/png;base64,iVBORw==', path: 'story.png' })
  })

  it('should refuse ViewImage outside the workspace, on protected paths and on non-image files', async () => {
    const tools = buildTools()

    await expect(tools.get('ViewImage')!.call({ path: '../outside.png' })).rejects.toThrow('inside the workspace')
    await expect(tools.get('ViewImage')!.call({ path: 'certs/a.pem' })).rejects.toThrow('protected file')
    await expect(tools.get('ViewImage')!.call({ path: 'notes.md' })).rejects.toThrow('PNG, JPEG or WebP')
  })
})
