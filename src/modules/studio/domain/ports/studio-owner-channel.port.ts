export abstract class StudioOwnerChannelPort {
  cachedOwnerChatId?(): string | undefined
  abstract findOwnerChatId(): Promise<string>
  abstract sendOwnerMessage(text: string, clientId?: string): Promise<string>
}
