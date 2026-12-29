import { Module } from '@nestjs/common'
import { ExtractDocumentTextUseCase } from './application/use-cases/extract-document-text.use-case.js'
import { DocumentTextExtractorPort } from './domain/ports/document-text-extractor.port.js'
import { CommandLineDocumentTextExtractorAdapter } from './infrastructure/command-line.document-text-extractor.adapter.js'

@Module({
  providers: [ExtractDocumentTextUseCase, { provide: DocumentTextExtractorPort, useClass: CommandLineDocumentTextExtractorAdapter }],
  exports: [ExtractDocumentTextUseCase],
})
export class DocumentsModule {}
