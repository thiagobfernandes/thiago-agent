import { findSlackEventRejection, SlackEventRejectionEnum } from './slack-event.validator.js'

const access = { expectedWorkspaceId: 'T1', authorizedUserIds: ['UOWNER'], botUserId: 'UBOT' }
const ownerEvent = { type: 'app_mention', user: 'UOWNER', text: '@Atlas oi', channel: 'C1', ts: '1.1' }

describe('findSlackEventRejection', () => {
  it('should accept the owner in the configured workspace', () => {
    expect(findSlackEventRejection('T1', ownerEvent, access)).toBeUndefined()
  })

  it.each([
    [SlackEventRejectionEnum.WRONG_WORKSPACE, 'T2', ownerEvent],
    [SlackEventRejectionEnum.BOT_OR_SYSTEM_MESSAGE, 'T1', { ...ownerEvent, bot_id: 'B1' }],
    [SlackEventRejectionEnum.BOT_OR_SYSTEM_MESSAGE, 'T1', { ...ownerEvent, subtype: 'message_changed' }],
    [SlackEventRejectionEnum.OWN_MESSAGE, 'T1', { ...ownerEvent, user: 'UBOT' }],
    [SlackEventRejectionEnum.UNAUTHORIZED_USER, 'T1', { ...ownerEvent, user: 'USTRANGER' }],
    [SlackEventRejectionEnum.INCOMPLETE_EVENT, 'T1', { ...ownerEvent, text: undefined }],
  ])('should reject with %s', (rejection, teamId, slackEvent) => {
    expect(findSlackEventRejection(teamId, slackEvent, { ...access, authorizedUserIds: [...access.authorizedUserIds, 'UBOT'] })).toBe(rejection)
  })
})
