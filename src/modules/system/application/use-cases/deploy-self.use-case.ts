import { Injectable, Logger } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { SelfDeployerPort } from '../../domain/ports/self-deployer.port.js'
import type { ApplicationRestartOutputDTO } from '../dtos/application-restart-output.dto.js'
import { extractOutputTail } from './restart-application.use-case.js'

export const SELF_DEPLOY_BRANCH_PATTERN = /^nous\/[a-z0-9-]+$/

@Injectable()
export class DeploySelfUseCase implements UseCasePort<string, ApplicationRestartOutputDTO> {
  private readonly logger = new Logger(DeploySelfUseCase.name)

  constructor(private readonly selfDeployer: SelfDeployerPort) {}

  async execute(branch: string): Promise<ApplicationRestartOutputDTO> {
    this.validateBranch(branch)
    const applicationRestartResult = await this.selfDeployer.deploy(branch)
    if (!applicationRestartResult.succeeded) {
      this.logger.warn({ event: LogEventEnum.SELF_DEPLOY_REFUSED, message: 'self deploy refused' })
      return { restartScheduled: false, failureReason: extractOutputTail(applicationRestartResult.output) }
    }
    this.logger.log({ event: LogEventEnum.SELF_DEPLOY_SCHEDULED, message: 'self deploy scheduled' })
    return { restartScheduled: true }
  }

  private validateBranch(branch: string): void {
    if (SELF_DEPLOY_BRANCH_PATTERN.test(branch)) return
    throw new DomainException('deploy-self', 'invalid branch', 'branch must be nous/<task code>', ExceptionStatusEnum.BAD_REQUEST)
  }
}
