import { execFile } from 'node:child_process'
import { readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { Injectable } from '@nestjs/common'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { SelfDeployerPort } from '../domain/ports/self-deployer.port.js'
import type { ApplicationRestartResultType } from '../domain/types/application-restart-result.type.js'
import { SystemEnvironmentSchema } from './system-environment.schema.js'

const execFileAsync = promisify(execFile)
const SCHEDULE_TIMEOUT_MS = 30_000
const RESULT_FILE = 'storage/logs/self-deploy.last'
const NOT_RUNNING_UNDER_PM2_TEXT = 'o app não está rodando pelo pm2; o deploy precisa do restart.sh'

type ExecFileErrorType = Error & { stdout?: string; stderr?: string }

// O script só agenda e volta: o deploy roda desacoplado, porque o restart derruba este processo.
@Injectable()
export class SelfDeployScriptAdapter extends SelfDeployerPort {
  private readonly environment = createEnvironment(SystemEnvironmentSchema)

  async deploy(branch: string): Promise<ApplicationRestartResultType> {
    if (process.env.pm_id === undefined) return { succeeded: false, output: NOT_RUNNING_UNDER_PM2_TEXT }
    try {
      const { stdout } = await execFileAsync(path.resolve(process.cwd(), this.environment.APP_SELF_DEPLOY_SCRIPT_PATH), [branch], {
        cwd: process.cwd(),
        timeout: SCHEDULE_TIMEOUT_MS,
      })
      return { succeeded: true, output: stdout }
    } catch (error) {
      const execFileError = error as ExecFileErrorType
      return { succeeded: false, output: execFileError.stderr || execFileError.stdout || execFileError.message }
    }
  }

  async consumeLastResult(): Promise<string | undefined> {
    const resultPath = path.resolve(process.cwd(), RESULT_FILE)
    const result = await readFile(resultPath, 'utf8').catch(() => undefined)
    if (result === undefined) return undefined
    await rm(resultPath, { force: true })
    return result.trim() || undefined
  }
}
