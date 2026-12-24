import { Module } from '@nestjs/common'
import { FindProfileEntriesUseCase } from './application/use-cases/find-profile-entries.use-case.js'
import { FindProfileSummaryUseCase } from './application/use-cases/find-profile-summary.use-case.js'
import { ProfileSourcePort } from './domain/ports/profile-source.port.js'
import { ProfileJsonlSourceAdapter } from './infrastructure/profile-jsonl.source.adapter.js'

@Module({
  providers: [FindProfileSummaryUseCase, FindProfileEntriesUseCase, { provide: ProfileSourcePort, useClass: ProfileJsonlSourceAdapter }],
  exports: [FindProfileSummaryUseCase, FindProfileEntriesUseCase],
})
export class ProfileModule {}
