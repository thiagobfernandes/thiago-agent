import Joi from 'joi'

const DEFAULT_DOCUMENT_ALLOWED_DIRS = ['/home/thiagobfer/dev/agent-workspace', '/home/thiagobfer/dev/thiago-agent/storage/documents'].join(',')

export type WhatsAppEnvironmentType = {
  WHATSAPP_ENABLED: boolean
  WHATSAPP_AUTH_PATH: string
  WHATSAPP_ALLOWED_PHONES: string
  WHATSAPP_DOCUMENT_ALLOWED_DIRS: string
  WHATSAPP_STARTUP_NOTIFY_PHONE: string
  WHATSAPP_OWNER_PHONE: string
  WHATSAPP_PROTECTED_PHONES: string
  WHATSAPP_AUDIO_DOWNLOAD_TIMEOUT_MS: number
  WHATSAPP_AUDIO_MAX_BYTES: number
}

export const WhatsAppEnvironmentSchema = Joi.object<WhatsAppEnvironmentType>({
  WHATSAPP_ENABLED: Joi.boolean().default(true),
  WHATSAPP_AUTH_PATH: Joi.string().default('.whatsapp-auth'),
  WHATSAPP_ALLOWED_PHONES: Joi.string()
    .pattern(/^\d+(,\d+)*$/)
    .required(),
  WHATSAPP_DOCUMENT_ALLOWED_DIRS: Joi.string().empty('').default(DEFAULT_DOCUMENT_ALLOWED_DIRS),
  // Sem número configurado, o aviso de inicialização não é enviado.
  WHATSAPP_STARTUP_NOTIFY_PHONE: Joi.string().pattern(/^\d+$/).empty('').default(''),
  // Sem dono configurado, ninguém manda PDF a terceiros.
  WHATSAPP_OWNER_PHONE: Joi.string().pattern(/^\d+$/).empty('').default(''),
  // O dono é sempre protegido, mesmo fora desta lista.
  WHATSAPP_PROTECTED_PHONES: Joi.string()
    .pattern(/^\d+(,\d+)*$/)
    .empty('')
    .default(''),
  // Sem limite, um servidor de mídia travado prende a fila de mensagens.
  WHATSAPP_AUDIO_DOWNLOAD_TIMEOUT_MS: Joi.number().integer().positive().empty('').default(60000),
  // Recusa antes do download, pelo tamanho que o WhatsApp declara; manter igual a AUDIO_TRANSCRIPTION_MAX_BYTES.
  WHATSAPP_AUDIO_MAX_BYTES: Joi.number()
    .integer()
    .positive()
    .empty('')
    .default(16 * 1024 * 1024),
})
