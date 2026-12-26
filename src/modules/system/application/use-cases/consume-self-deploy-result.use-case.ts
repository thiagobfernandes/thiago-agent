import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { SelfDeployerPort } from '../../domain/ports/self-deployer.port.js'

@Injectable()
export class ConsumeSelfDeployResultUseCase implements UseCasePort<void, string | undefined> {
  constructor(private readonly selfDeployer: SelfDeployerPort) {}

  async execute(): Promise<string | undefined> {
    return this.selfDeployer.consumeLastResult()
  }
}
