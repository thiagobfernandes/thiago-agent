import { StudioCommandEnum } from '../../domain/enums/studio-command.enum.js'
import { StudioOwnerChannelPort } from '../../domain/ports/studio-owner-channel.port.js'
import { SendStudioCommandUseCase } from './send-studio-command.use-case.js'

describe('SendStudioCommandUseCase', () => {
  it('should send the owner command to the owner conversation when a button is used', async () => {
    const studioOwnerChannel = { findOwnerChatId: vi.fn(), sendOwnerMessage: vi.fn(async () => 'studio-1') } satisfies StudioOwnerChannelPort
    const sendStudioCommandUseCase = new SendStudioCommandUseCase(studioOwnerChannel)

    const studioCommandOutput = await sendStudioCommandUseCase.execute({ command: StudioCommandEnum.APPROVE, code: 'NOUS-012' })

    expect(studioOwnerChannel.sendOwnerMessage).toHaveBeenCalledWith('aprovo NOUS-012')
    expect(studioCommandOutput).toEqual({ messageId: 'studio-1', text: 'aprovo NOUS-012' })
  })

  it('should send nothing when the command is invalid', async () => {
    const studioOwnerChannel = { findOwnerChatId: vi.fn(), sendOwnerMessage: vi.fn() } satisfies StudioOwnerChannelPort

    await expect(new SendStudioCommandUseCase(studioOwnerChannel).execute({ command: StudioCommandEnum.CANCEL })).rejects.toThrow('task code')
    expect(studioOwnerChannel.sendOwnerMessage).not.toHaveBeenCalled()
  })
})
