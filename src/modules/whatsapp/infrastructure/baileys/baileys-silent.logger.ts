import type { ILogger } from '@whiskeysockets/baileys/lib/Utils/logger.js'

// O Baileys loga payloads do protocolo (inclusive conteúdo de mensagens): nada disso pode ir para os logs do serviço.
// Conexão, QR e falhas são logados pelo adapter, com eventos próprios.
export const BaileysSilentLogger: ILogger = {
  level: 'silent',
  child: () => BaileysSilentLogger,
  trace: () => undefined,
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
}
