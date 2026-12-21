import path from 'node:path'
import type { AnyMessageContent } from '@whiskeysockets/baileys'

export enum WhatsAppFileKindEnum {
  IMAGE = 'image',
  VIDEO = 'video',
  AUDIO = 'audio',
  DOCUMENT = 'document',
}

type WhatsAppFileTypeType = { kind: WhatsAppFileKindEnum; mimetype: string }

const DEFAULT_MIMETYPE = 'application/octet-stream'

// Só os formatos que o WhatsApp exibe como foto, vídeo ou áudio vão como mídia; GIF e o resto vão como arquivo.
const FILE_TYPES_BY_EXTENSION: Record<string, WhatsAppFileTypeType> = {
  '.jpg': { kind: WhatsAppFileKindEnum.IMAGE, mimetype: 'image/jpeg' },
  '.jpeg': { kind: WhatsAppFileKindEnum.IMAGE, mimetype: 'image/jpeg' },
  '.png': { kind: WhatsAppFileKindEnum.IMAGE, mimetype: 'image/png' },
  '.webp': { kind: WhatsAppFileKindEnum.IMAGE, mimetype: 'image/webp' },
  '.mp4': { kind: WhatsAppFileKindEnum.VIDEO, mimetype: 'video/mp4' },
  '.3gp': { kind: WhatsAppFileKindEnum.VIDEO, mimetype: 'video/3gpp' },
  '.mp3': { kind: WhatsAppFileKindEnum.AUDIO, mimetype: 'audio/mpeg' },
  '.ogg': { kind: WhatsAppFileKindEnum.AUDIO, mimetype: 'audio/ogg' },
  '.opus': { kind: WhatsAppFileKindEnum.AUDIO, mimetype: 'audio/ogg; codecs=opus' },
  '.m4a': { kind: WhatsAppFileKindEnum.AUDIO, mimetype: 'audio/mp4' },
  '.aac': { kind: WhatsAppFileKindEnum.AUDIO, mimetype: 'audio/aac' },
  '.gif': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'image/gif' },
  '.pdf': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'application/pdf' },
  '.txt': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'text/plain' },
  '.md': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'text/markdown' },
  '.csv': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'text/csv' },
  '.json': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'application/json' },
  '.html': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'text/html' },
  '.xml': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'application/xml' },
  '.zip': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'application/zip' },
  '.svg': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'image/svg+xml' },
  '.doc': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'application/msword' },
  '.docx': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  '.xls': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'application/vnd.ms-excel' },
  '.xlsx': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  '.ppt': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'application/vnd.ms-powerpoint' },
  '.pptx': { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
}

export function resolveFileType(filePath: string): WhatsAppFileTypeType {
  return FILE_TYPES_BY_EXTENSION[path.extname(filePath).toLowerCase()] ?? { kind: WhatsAppFileKindEnum.DOCUMENT, mimetype: DEFAULT_MIMETYPE }
}

// Áudio não tem legenda no WhatsApp: quem chama manda a legenda como texto separado.
export function buildFileMessage(realFilePath: string, fileName: string, caption?: string): AnyMessageContent {
  const fileType = resolveFileType(realFilePath)
  const media = { url: realFilePath }
  if (fileType.kind === WhatsAppFileKindEnum.IMAGE) return { image: media, mimetype: fileType.mimetype, caption }
  if (fileType.kind === WhatsAppFileKindEnum.VIDEO) return { video: media, mimetype: fileType.mimetype, caption }
  if (fileType.kind === WhatsAppFileKindEnum.AUDIO) return { audio: media, mimetype: fileType.mimetype }
  return { document: media, mimetype: fileType.mimetype, fileName, caption }
}
