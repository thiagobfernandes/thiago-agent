import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { Injectable, Logger } from '@nestjs/common'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { LogEventEnum } from '../../../shared/observability/logger/log-event.enum.js'
import { ProfileSourcePort } from '../domain/ports/profile-source.port.js'
import { ProfileEntryType, ProfileSourceReferenceType } from '../domain/types/profile-entry.type.js'
import { ProfileEnvironmentSchema } from './profile-environment.schema.js'

const JSONL_EXTENSION = '.jsonl'
const FILE_NOT_FOUND_CODES = ['ENOENT', 'ENOTDIR']
const REQUIRED_TEXT_FIELDS = ['id', 'titulo', 'capitulo', 'texto'] as const

type RawProfileLineType = Record<string, unknown>

@Injectable()
export class ProfileJsonlSourceAdapter extends ProfileSourcePort {
  private readonly logger = new Logger(ProfileJsonlSourceAdapter.name)
  private readonly profilePath = path.resolve(process.cwd(), createEnvironment(ProfileEnvironmentSchema).PROFILE_PATH)

  // Sem cache de propósito: trocar o arquivo vale na próxima pergunta, sem reiniciar nem reindexar.
  async findAll(): Promise<ProfileEntryType[]> {
    const fileNames = await this.findJsonlFileNames()
    const profileEntryLists = await Promise.all(fileNames.map((fileName) => this.readEntries(fileName)))
    return profileEntryLists.flat()
  }

  private async findJsonlFileNames(): Promise<string[]> {
    try {
      const fileNames = await readdir(this.profilePath)
      return fileNames.filter((fileName) => fileName.endsWith(JSONL_EXTENSION)).sort()
    } catch (error) {
      if (isFileNotFound(error)) return []
      throw error
    }
  }

  private async readEntries(fileName: string): Promise<ProfileEntryType[]> {
    const content = await readFile(path.join(this.profilePath, fileName), 'utf8')
    return content.split('\n').flatMap((line, lineIndex) => this.parseLine(line, fileName, lineIndex + 1))
  }

  // Linha inválida é pulada com aviso (só arquivo e número da linha, nunca o conteúdo): uma linha ruim não derruba o perfil inteiro.
  private parseLine(line: string, fileName: string, lineNumber: number): ProfileEntryType[] {
    if (!line.trim()) return []
    const rawProfileLine = parseJsonObject(line)
    if (!rawProfileLine || !hasRequiredFields(rawProfileLine)) {
      this.logger.warn({ event: LogEventEnum.PROFILE_ENTRY_INVALID, message: 'profile line skipped', fileName, lineNumber })
      return []
    }
    return rawProfileLine.indexar === false ? [] : [mapProfileEntry(rawProfileLine)]
  }
}

function parseJsonObject(line: string): RawProfileLineType | undefined {
  try {
    const parsed: unknown = JSON.parse(line)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as RawProfileLineType) : undefined
  } catch {
    return undefined
  }
}

function hasRequiredFields(rawProfileLine: RawProfileLineType): boolean {
  return REQUIRED_TEXT_FIELDS.every((field) => typeof rawProfileLine[field] === 'string' && Boolean((rawProfileLine[field] as string).trim()))
}

function mapProfileEntry(rawProfileLine: RawProfileLineType): ProfileEntryType {
  return {
    id: String(rawProfileLine.id).trim(),
    title: String(rawProfileLine.titulo),
    chapter: String(rawProfileLine.capitulo),
    kind: toText(rawProfileLine.tipo),
    status: toText(rawProfileLine.status),
    question: toText(rawProfileLine.pergunta),
    text: String(rawProfileLine.texto),
    version: toText(rawProfileLine.versao),
    baseDate: toText(rawProfileLine.data_base),
    weeks: toTextList(rawProfileLine.semanas),
    relatedQueries: toTextList(rawProfileLine.consultas_relacionadas),
    sources: toSources(rawProfileLine.fontes),
    confirmedProgress: toText(rawProfileLine.progresso_confirmado) || undefined,
  }
}

function toText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function toTextList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function toSources(value: unknown): ProfileSourceReferenceType[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((source) => {
    if (typeof source !== 'object' || source === null) return []
    const { name, url } = source as Record<string, unknown>
    return typeof name === 'string' ? [{ name, url: typeof url === 'string' ? url : undefined }] : []
  })
}

function isFileNotFound(error: unknown): boolean {
  return error instanceof Error && FILE_NOT_FOUND_CODES.includes((error as NodeJS.ErrnoException).code ?? '')
}
