import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'
import { Injectable } from '@nestjs/common'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { ApplicationRestarterPort } from '../domain/ports/application-restarter.port.js'
import type { ApplicationRestartResultType } from '../domain/types/application-restart-result.type.js'
import { SystemEnvironmentSchema } from './system-environment.schema.js'

const execFileAsync = promisify(execFile)

const SCRIPT_MAX_BUFFER_BYTES = 10 * 1024 * 1024
const NOT_RUNNING_UNDER_PM2_TEXT = 'o app não está rodando pelo pm2; faça a migração primeiro'

type ExecFileErrorType = Error & { stdout?: string; stderr?: string }

@Injectable()
export class ApplicationRestartScriptAdapter extends ApplicationRestarterPort {
  private readonly environment = createEnvironment(SystemEnvironmentSchema)
  private restartInProgress?: Promise<ApplicationRestartResultType>

  // Fora do pm2 (ex: yarn start no terminal) o script subiria uma segunda instância concorrendo pela sessão do WhatsApp.
  async restart(): Promise<ApplicationRestartResultType> {
    if (!isRunningUnderPm2()) return { succeeded: false, output: NOT_RUNNING_UNDER_PM2_TEXT }
    this.restartInProgress ??= this.runRestartScript().finally(() => {
      this.restartInProgress = undefined
    })
    return this.restartInProgress
  }

  private async runRestartScript(): Promise<ApplicationRestartResultType> {
    try {
      const { stdout } = await execFileAsync(path.resolve(process.cwd(), this.environment.APP_RESTART_SCRIPT_PATH), [], {
        cwd: process.cwd(),
        timeout: this.environment.APP_RESTART_TIMEOUT_MS,
        maxBuffer: SCRIPT_MAX_BUFFER_BYTES,
      })
      return { succeeded: true, output: stdout }
    } catch (error) {
      return mapExecError(error)
    }
  }
}

function isRunningUnderPm2(): boolean {
  return process.env.pm_id !== undefined
}

function mapExecError(error: unknown): ApplicationRestartResultType {
  const execFileError = error as ExecFileErrorType
  return { succeeded: false, output: execFileError.stderr || execFileError.stdout || execFileError.message || String(error) }
}
