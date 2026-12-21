import { execFile } from 'node:child_process'
import path from 'node:path'
import { ApplicationRestartScriptAdapter } from './application-restart-script.adapter.js'

vi.mock('node:child_process', () => ({ execFile: vi.fn() }))

type ExecFileCallbackType = (error: unknown, result?: { stdout: string; stderr: string }) => void

const execFileMock = vi.mocked(execFile) as unknown as ReturnType<typeof vi.fn>

function mockExecFileResult(error: unknown, stdout = '', stderr = ''): void {
  execFileMock.mockImplementation((_file: string, _args: string[], _options: object, callback: ExecFileCallbackType) => {
    setImmediate(() => (error ? callback(Object.assign(error as object, { stdout, stderr })) : callback(null, { stdout, stderr })))
  })
}

describe('ApplicationRestartScriptAdapter', () => {
  beforeEach(() => {
    execFileMock.mockReset()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('should refuse without running the script when the app is not running under pm2', async () => {
    vi.stubEnv('pm_id', undefined)
    const applicationRestartScriptAdapter = new ApplicationRestartScriptAdapter()

    const applicationRestartResult = await applicationRestartScriptAdapter.restart()

    expect(applicationRestartResult).toEqual({ succeeded: false, output: 'o app não está rodando pelo pm2; faça a migração primeiro' })
    expect(execFileMock).not.toHaveBeenCalled()
  })

  it('should run the configured script from the project dir and return its output when it succeeds', async () => {
    vi.stubEnv('pm_id', '0')
    mockExecFileResult(undefined, 'Build ok; restart agendado.\n')
    const applicationRestartScriptAdapter = new ApplicationRestartScriptAdapter()

    const applicationRestartResult = await applicationRestartScriptAdapter.restart()

    expect(applicationRestartResult).toEqual({ succeeded: true, output: 'Build ok; restart agendado.\n' })
    expect(execFileMock).toHaveBeenCalledWith(
      path.resolve(process.cwd(), 'scripts/restart.sh'),
      [],
      expect.objectContaining({ cwd: process.cwd(), timeout: 300000 }),
      expect.any(Function),
    )
  })

  it('should return the stderr as a failure instead of throwing when the script fails', async () => {
    vi.stubEnv('pm_id', '0')
    mockExecFileResult(new Error('Command failed'), '', 'Build falhou; o app NÃO foi reiniciado.\nerror TS2322')
    const applicationRestartScriptAdapter = new ApplicationRestartScriptAdapter()

    const applicationRestartResult = await applicationRestartScriptAdapter.restart()

    expect(applicationRestartResult).toEqual({ succeeded: false, output: 'Build falhou; o app NÃO foi reiniciado.\nerror TS2322' })
  })

  it('should reuse the restart in progress when a second restart is requested before the first finishes', async () => {
    vi.stubEnv('pm_id', '0')
    mockExecFileResult(undefined, 'Build ok; restart agendado.\n')
    const applicationRestartScriptAdapter = new ApplicationRestartScriptAdapter()

    const [firstRestartResult, secondRestartResult] = await Promise.all([applicationRestartScriptAdapter.restart(), applicationRestartScriptAdapter.restart()])

    expect(execFileMock).toHaveBeenCalledTimes(1)
    expect(secondRestartResult).toBe(firstRestartResult)
  })
})
