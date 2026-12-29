import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { Injectable } from '@nestjs/common'
import { DocumentExtractionFailureEnum } from '../domain/enums/document-extraction-failure.enum.js'
import { DocumentKindEnum } from '../domain/enums/document-kind.enum.js'
import { DocumentExtractionException } from '../domain/exceptions/document-extraction.exception.js'
import { DocumentTextExtractorPort } from '../domain/ports/document-text-extractor.port.js'

const execFileAsync = promisify(execFile)

const TEMPORARY_DIR_PREFIX = 'nous-document-'
const TOOL_TIMEOUT_MS = 30_000
// Também limita um DOCX que descompacta para muito mais do que o tamanho do arquivo.
const TOOL_MAX_BUFFER_BYTES = 20 * 1024 * 1024
const XML_ENTITIES: Readonly<Record<string, string>> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&amp;': '&' }

// pdftotext (poppler) e unzip rodam na própria máquina, via execFile e sem shell: o documento não vai para nenhum serviço.
@Injectable()
export class CommandLineDocumentTextExtractorAdapter extends DocumentTextExtractorPort {
  async extract(content: Buffer, kind: DocumentKindEnum): Promise<string> {
    if (kind === DocumentKindEnum.TEXT) return decodeText(content)
    const workDir = await mkdtemp(path.join(os.tmpdir(), TEMPORARY_DIR_PREFIX))
    try {
      const inputPath = path.join(workDir, 'input')
      await writeFile(inputPath, content)
      if (kind === DocumentKindEnum.PDF) return await this.runTool('pdftotext', ['-layout', '-nopgbrk', '-enc', 'UTF-8', inputPath, '-'])
      return parseWordXml(await this.runTool('unzip', ['-p', inputPath, 'word/document.xml']))
    } finally {
      await rm(workDir, { recursive: true, force: true })
    }
  }

  private async runTool(tool: string, args: string[]): Promise<string> {
    try {
      return (await execFileAsync(tool, args, { timeout: TOOL_TIMEOUT_MS, maxBuffer: TOOL_MAX_BUFFER_BYTES })).stdout
    } catch (error) {
      const isExitCode = typeof (error as { code?: unknown }).code === 'number'
      throw new DocumentExtractionException(isExitCode ? DocumentExtractionFailureEnum.INVALID : DocumentExtractionFailureEnum.UNAVAILABLE)
    }
  }
}

function decodeText(content: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(content)
  } catch {
    throw new DocumentExtractionException(DocumentExtractionFailureEnum.INVALID)
  }
}

// Só o texto: parágrafo e linha de tabela viram quebra, célula vira " | ".
function parseWordXml(xml: string): string {
  return xml
    .replace(/<\/w:p>\s*<\/w:tc>/g, ' | ')
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>|<\/w:p>|<\/w:tr>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:lt|gt|quot|apos|amp);/g, (entity) => XML_ENTITIES[entity])
}
