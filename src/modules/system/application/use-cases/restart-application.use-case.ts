import { Injectable, Logger } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { ApplicationRestarterPort } from '../../domain/ports/application-restarter.port.js'
import type { ApplicationRestartOutputDTO } from '../dtos/application-restart-output.dto.js'

const FAILURE_REASON_MAX_LINES = 20
const FAILURE_REASON_MAX_CHARACTERS = 1500

@Injectable()
export class RestartApplicationUseCase implements UseCasePort<void, ApplicationRestartOutputDTO> {
  private readonly logger = new Logger(RestartApplicationUseCase.name)

  constructor(private readonly applicationRestarter: ApplicationRestarterPort) {}

  // A saída do build não vai para o log: pode trazer caminhos e trechos de código; ela segue só para o solicitante.
  async execute(): Promise<ApplicationRestartOutputDTO> {
    const applicationRestartResult = await this.applicationRestarter.restart()
    if (!applicationRestartResult.succeeded) {
      this.logger.warn({ event: LogEventEnum.APPLICATION_RESTART_FAILED, message: 'application restart refused or build failed' })
      return { restartScheduled: false, failureReason: extractOutputTail(applicationRestartResult.output) }
    }
    this.logger.log({ event: LogEventEnum.APPLICATION_RESTART_SCHEDULED, message: 'application restart scheduled' })
    return { restartScheduled: true }
  }
}

// O fim da saída é onde o tsc/nest coloca os erros; o limite mantém a mensagem legível no WhatsApp.
export function extractOutputTail(output: string): string {
  const outputTail = output
    .split('\n')
    .map((outputLine) => outputLine.trimEnd())
    .filter((outputLine) => outputLine.length > 0)
    .slice(-FAILURE_REASON_MAX_LINES)
    .join('\n')
  return outputTail.slice(-FAILURE_REASON_MAX_CHARACTERS)
}
