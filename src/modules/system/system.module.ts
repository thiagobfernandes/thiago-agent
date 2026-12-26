import { Module } from '@nestjs/common'
import { ConsumeSelfDeployResultUseCase } from './application/use-cases/consume-self-deploy-result.use-case.js'
import { DeploySelfUseCase } from './application/use-cases/deploy-self.use-case.js'
import { RestartApplicationUseCase } from './application/use-cases/restart-application.use-case.js'
import { ApplicationRestarterPort } from './domain/ports/application-restarter.port.js'
import { SelfDeployerPort } from './domain/ports/self-deployer.port.js'
import { ApplicationRestartScriptAdapter } from './infrastructure/application-restart-script.adapter.js'
import { SelfDeployScriptAdapter } from './infrastructure/self-deploy-script.adapter.js'

@Module({
  providers: [
    RestartApplicationUseCase,
    DeploySelfUseCase,
    ConsumeSelfDeployResultUseCase,
    { provide: ApplicationRestarterPort, useClass: ApplicationRestartScriptAdapter },
    { provide: SelfDeployerPort, useClass: SelfDeployScriptAdapter },
  ],
  exports: [RestartApplicationUseCase, DeploySelfUseCase, ConsumeSelfDeployResultUseCase],
})
export class SystemModule {}
