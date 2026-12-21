import { Module } from '@nestjs/common'
import { RestartApplicationUseCase } from './application/use-cases/restart-application.use-case.js'
import { ApplicationRestarterPort } from './domain/ports/application-restarter.port.js'
import { ApplicationRestartScriptAdapter } from './infrastructure/application-restart-script.adapter.js'

@Module({
  providers: [
    RestartApplicationUseCase,
    { provide: ApplicationRestarterPort, useClass: ApplicationRestartScriptAdapter },
  ],
  exports: [RestartApplicationUseCase],
})
export class SystemModule {}
