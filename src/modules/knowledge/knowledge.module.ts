import { Module } from '@nestjs/common'
import { FindKnowledgeByIdsUseCase } from './application/use-cases/find-knowledge-by-ids.use-case.js'
import { KnowledgeLibraryPort } from './domain/ports/knowledge-library.port.js'
import { KnowledgeMarkdownLibraryAdapter } from './infrastructure/knowledge-markdown.library.adapter.js'

@Module({
  providers: [FindKnowledgeByIdsUseCase, { provide: KnowledgeLibraryPort, useClass: KnowledgeMarkdownLibraryAdapter }],
  exports: [FindKnowledgeByIdsUseCase],
})
export class KnowledgeModule {}
