import { ApplicationRestarterPort } from '../../domain/ports/application-restarter.port.js'
import type { ApplicationRestartResultType } from '../../domain/types/application-restart-result.type.js'
import { RestartApplicationUseCase } from './restart-application.use-case.js'

function buildUseCase(applicationRestartResult: ApplicationRestartResultType) {
  const applicationRestarter = { restart: vi.fn(async () => applicationRestartResult) } satisfies ApplicationRestarterPort
  return { applicationRestarter, restartApplicationUseCase: new RestartApplicationUseCase(applicationRestarter) }
}

function buildLines(count: number, prefix: string): string[] {
  return Array.from({ length: count }, (_, lineIndex) => `${prefix} ${lineIndex + 1}`)
}

describe('RestartApplicationUseCase', () => {
  it('should report the restart as scheduled when the restarter succeeds', async () => {
    const { applicationRestarter, restartApplicationUseCase } = buildUseCase({ succeeded: true, output: 'Build ok; restart agendado.' })

    const applicationRestartOutputDTO = await restartApplicationUseCase.execute()

    expect(applicationRestarter.restart).toHaveBeenCalledTimes(1)
    expect(applicationRestartOutputDTO).toEqual({ restartScheduled: true })
  })

  it('should return only the last non empty lines of the output when the restarter fails', async () => {
    const output = [...buildLines(30, 'linha'), '', '   ', 'error TS2322: tipo errado', ''].join('\n')
    const { restartApplicationUseCase } = buildUseCase({ succeeded: false, output })

    const applicationRestartOutputDTO = await restartApplicationUseCase.execute()

    const failureLines = applicationRestartOutputDTO.failureReason?.split('\n') ?? []
    expect(applicationRestartOutputDTO.restartScheduled).toBe(false)
    expect(failureLines).toHaveLength(20)
    expect(failureLines[0]).toBe('linha 12')
    expect(failureLines.at(-1)).toBe('error TS2322: tipo errado')
  })

  it('should keep the failure reason within the character limit when the output lines are long', async () => {
    const output = [...buildLines(5, 'x'.repeat(600)), 'fim do erro'].join('\n')
    const { restartApplicationUseCase } = buildUseCase({ succeeded: false, output })

    const applicationRestartOutputDTO = await restartApplicationUseCase.execute()

    expect(applicationRestartOutputDTO.failureReason).toHaveLength(1500)
    expect(applicationRestartOutputDTO.failureReason?.endsWith('fim do erro')).toBe(true)
  })
})
