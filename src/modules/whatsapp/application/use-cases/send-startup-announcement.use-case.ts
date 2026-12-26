import { Injectable, Logger, Optional } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { ConsumeSelfDeployResultUseCase } from '../../../system/index.js'
import { WhatsAppMessengerPort } from '../../domain/ports/whatsapp-messenger.port.js'
import { buildStartupAnnouncementText } from '../builders/startup-announcement-message.builder.js'

const VISIBLE_PHONE_DIGITS = 4
const PHONE_JID_SUFFIX = '@s.whatsapp.net'

@Injectable()
export class SendStartupAnnouncementUseCase implements UseCasePort<string, void> {
  private readonly logger = new Logger(SendStartupAnnouncementUseCase.name)

  constructor(
    private readonly whatsAppMessenger: WhatsAppMessengerPort,
    @Optional() private readonly consumeSelfDeployResult?: ConsumeSelfDeployResultUseCase,
  ) {}

  // O aviso é best-effort: falhar ao avisar não pode derrubar a subida do app.
  async execute(phone: string): Promise<void> {
    try {
      const chatJid = await this.resolveChatJidOrDefault(phone)
      await this.whatsAppMessenger.sendText(chatJid, await this.buildAnnouncementText())
      this.logger.log({ event: LogEventEnum.WHATSAPP_STARTUP_ANNOUNCED, phoneSuffix: extractPhoneSuffix(phone), message: 'startup announcement sent' })
    } catch (error) {
      this.logger.error({ event: LogEventEnum.WHATSAPP_STARTUP_ANNOUNCEMENT_FAILED, phoneSuffix: extractPhoneSuffix(phone), error })
    }
  }

  // Depois de um deploy pedido pelo dono, o resultado vai junto: é assim que ele sabe se a versão nova subiu.
  private async buildAnnouncementText(): Promise<string> {
    const startupAnnouncementText = buildStartupAnnouncementText(new Date())
    const selfDeployResult = await this.consumeSelfDeployResult?.execute().catch(() => undefined)
    return selfDeployResult ? `${startupAnnouncementText}\n\nDeploy: ${selfDeployResult}` : startupAnnouncementText
  }

  // O número pode estar registrado com ou sem o nono dígito: vale o JID que o WhatsApp confirmar.
  private async resolveChatJidOrDefault(phone: string): Promise<string> {
    const chatJid = await this.whatsAppMessenger.resolveChatJid(phone)
    if (chatJid) return chatJid
    this.logger.warn({
      event: LogEventEnum.WHATSAPP_STARTUP_PHONE_UNCONFIRMED,
      phoneSuffix: extractPhoneSuffix(phone),
      message: 'phone not confirmed by whatsapp; using default jid',
    })
    return `${phone}${PHONE_JID_SUFFIX}`
  }
}

function extractPhoneSuffix(phone: string): string {
  return phone.slice(-VISIBLE_PHONE_DIGITS)
}
