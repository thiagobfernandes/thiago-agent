export abstract class StudioOwnerChannelPort {
  abstract findOwnerChatId(): Promise<string>
  abstract sendOwnerMessage(text: string): Promise<string>
}
