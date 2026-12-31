import { DevSessionCommandEnum } from '../../domain/enums/dev-session-command.enum.js'
import { isForAssistant, parseDevSessionCommand } from './dev-session-command.parser.js'

describe('parseDevSessionCommand', () => {
  it.each([
    ['abre sessão no contexty', 'contexty', undefined],
    ['Abra uma sessao dev no projeto Nexus Ops.', 'Nexus Ops', undefined],
    ['inicia sessão de desenvolvimento em contexty: arruma o login', 'contexty', 'arruma o login'],
    ['abre sessão no nous\ncorrige o bug\ne roda os testes', 'nous', 'corrige o bug\ne roda os testes'],
  ])('should open a session from "%s"', (text, project, instruction) => {
    expect(parseDevSessionCommand(text)).toEqual({ kind: DevSessionCommandEnum.OPEN, project, instruction })
  })

  it.each([
    ['retoma sessão', DevSessionCommandEnum.RESUME],
    ['continua a sessão no contexty', DevSessionCommandEnum.RESUME],
    ['fecha sessão', DevSessionCommandEnum.CLOSE],
    ['Encerra a sessão.', DevSessionCommandEnum.CLOSE],
    ['para', DevSessionCommandEnum.STOP],
    ['Pare!', DevSessionCommandEnum.STOP],
    ['status da sessão?', DevSessionCommandEnum.STATUS],
  ])('should read "%s" as %s', (text, kind) => {
    expect(parseDevSessionCommand(text)?.kind).toBe(kind)
  })

  it.each(['continua', 'para de usar esse componente', 'fecha o modal ao clicar fora', 'abre o arquivo de sessão', 'a sessão do usuário expira cedo'])(
    'should leave "%s" as conversation',
    (text) => {
      expect(parseDevSessionCommand(text)).toBeUndefined()
    },
  )
})

describe('isForAssistant', () => {
  it.each([
    ['James, como estão as demandas?', undefined, true],
    ['aprovo NOU-123', undefined, true],
    ['pode seguir', '[NOU-123] Plano pronto', true],
    ['aprovo', undefined, false],
    ['o jamesbond.ts quebrou', undefined, false],
  ])('should decide "%s" (quoting %s) as %s', (text, quotedText, expected) => {
    expect(isForAssistant(text, quotedText)).toBe(expected)
  })
})
