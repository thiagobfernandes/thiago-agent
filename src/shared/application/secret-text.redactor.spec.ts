import { redactSecretText } from './secret-text.redactor.js'

describe('redactSecretText', () => {
  it.each([
    ['slack bot token', 'use xoxb-1234567890-abcdefghij agora'],
    ['slack app token', 'xapp-1-A0123456789-abcdef'],
    ['github token', 'ghp_abcdefghijklmnopqrstuvwxyz0123'],
    ['anthropic key', 'sk-ant-abcdefghijklmnopqrstuvwxyz'],
    ['trello token', 'ATTAabcdefghijklmnopqrstuvwxyz012345'],
    ['bearer header', 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz'],
    ['assignment', 'TRELLO_TOKEN=abc123'],
  ])('should hide a %s', (_kind, text) => {
    expect(redactSecretText(text)).toContain('[redacted]')
  })

  it('should keep ordinary text untouched', () => {
    expect(redactSecretText('[CTX-042] Implementar recuperação de senha')).toBe('[CTX-042] Implementar recuperação de senha')
  })
})
