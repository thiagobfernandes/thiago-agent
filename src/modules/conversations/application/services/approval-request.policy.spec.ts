import { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'
import { ConversationMessageRoleEnum } from '../../domain/enums/conversation-message-role.enum.js'
import { buildApprovalConfirmationReply, isApprovalRequestOpen } from './approval-request.policy.js'

const PLAN = 'Plano pro Orbita · revisão 1:\n- filtro opcional\nSe estiver ok, é só falar “pode seguir”.'
const assistant = (text: string) => ConversationMessageEntity.create({ conversationId: 'c', role: ConversationMessageRoleEnum.ASSISTANT, text })
const requester = (text: string) => ConversationMessageEntity.create({ conversationId: 'c', role: ConversationMessageRoleEnum.REQUESTER, text })

describe('isApprovalRequestOpen', () => {
  it('should be closed without a pending plan', () => {
    expect(isApprovalRequestOpen([assistant(PLAN)])).toBe(false)
  })

  it('should be open while the plan or an approval request is the last thing the James said', () => {
    expect(isApprovalRequestOpen([assistant(PLAN)], PLAN)).toBe(true)
    expect(isApprovalRequestOpen([assistant(PLAN), requester('e o teste?'), assistant('Cobre com e sem filtro. Posso seguir?')], PLAN)).toBe(true)
    expect(isApprovalRequestOpen([assistant(PLAN), requester('sim'), assistant(buildApprovalConfirmationReply('ORB-001'))], PLAN)).toBe(true)
  })

  it('should stay open after plain answers, however many messages later (C28)', () => {
    const history = [assistant(PLAN), requester('quanto tempo?'), assistant('Umas duas horas.'), requester('migração?'), assistant('Não.')]
    expect(isApprovalRequestOpen(history, PLAN)).toBe(true)
    expect(isApprovalRequestOpen([requester('oi')], PLAN)).toBe(true)
  })

  it('should be closed when the last message of the James asked something else (C29)', () => {
    expect(isApprovalRequestOpen([assistant(PLAN), requester('falta algo?'), assistant('Nada bloqueia. Quer ver um resumo?')], PLAN)).toBe(false)
    expect(isApprovalRequestOpen([assistant(PLAN), assistant('Prefere filtro por bairro ou por raio? 🙂')], PLAN)).toBe(false)
  })
})

describe('buildApprovalConfirmationReply', () => {
  it('should name the target and say that nothing was approved', () => {
    expect(buildApprovalConfirmationReply('ORB-001')).toMatch(/o plano ORB-001\?.*pode seguir.*nada foi aprovado/)
    expect(buildApprovalConfirmationReply()).toContain('o plano em discussão')
  })
})
