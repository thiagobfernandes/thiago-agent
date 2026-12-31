import { StudioCommandEnum } from '../../domain/enums/studio-command.enum.js'
import { buildStudioCommandText } from './studio-command.builder.js'

describe('buildStudioCommandText', () => {
  it('should build the same owner commands the Atlas recognizes when a button is used', () => {
    expect(buildStudioCommandText({ command: StudioCommandEnum.APPROVE, code: 'nous-012' })).toBe('aprovo NOUS-012')
    expect(buildStudioCommandText({ command: StudioCommandEnum.CANCEL, code: 'CTX-014' })).toBe('cancela CTX-014')
    expect(buildStudioCommandText({ command: StudioCommandEnum.RESUME, code: 'CTX-014' })).toBe('retoma CTX-014')
    expect(buildStudioCommandText({ command: StudioCommandEnum.ANSWER, code: 'CTX-014', text: ' pode gerar ' })).toBe('responde CTX-014: pode gerar')
  })

  it('should pass the message through when the owner writes to James', () => {
    expect(buildStudioCommandText({ command: StudioCommandEnum.MESSAGE, text: 'como está a fila?' })).toBe('como está a fila?')
  })

  it('should reject the command when the code or the text is missing', () => {
    expect(() => buildStudioCommandText({ command: StudioCommandEnum.APPROVE, code: 'aprovo tudo' })).toThrow('task code')
    expect(() => buildStudioCommandText({ command: StudioCommandEnum.ANSWER, code: 'CTX-014', text: '  ' })).toThrow('text is required')
    expect(() => buildStudioCommandText({ command: StudioCommandEnum.MESSAGE })).toThrow('text is required')
  })
})
