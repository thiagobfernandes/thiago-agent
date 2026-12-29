import { buildRequestEnvelope } from '../../../shared/agent-kit/domain/request-envelope.js'
import { ConversationActionEnum as Action } from './conversation-action.enum.js'
import {
  MACHINE_OWNER_ONLY_REPLY,
  MISSING_ANSWER_TARGET_REPLY,
  MISSING_TARGET_REPLY,
  NOTHING_TO_APPROVE_REPLY,
  UNKNOWN_PROJECT_REPLY,
  resolveConversationDecision,
} from './conversation-decision.resolver.js'
import { ConversationIntentEnum as Intent } from './conversation-intent.enum.js'
import type { ConversationalInputType, ConversationIntentOutputType } from './conversational.types.js'
import { MemoryOperationEnum } from './memory-operation.enum.js'
import { PreferenceKeyEnum } from './preference-key.enum.js'
import { ProjectIntentEnum } from './project-intent.enum.js'
import { SpecialistEnum } from './specialist.enum.js'

const OWNER_INPUT: ConversationalInputType = { message: '', history: [], projects: ['orbita: Orbita (ORB)', 'caderno: Caderno (CAD)'] }
const WITH_JAMES_PLAN: ConversationalInputType = { ...OWNER_INPUT, pendingPlan: '1. Mandar o resumo' }
const WITH_ATLAS_PLAN: ConversationalInputType = { ...OWNER_INPUT, pendingPlan: 'Plano pro Orbita · revisão 1', pendingProjectPlan: true }

const resolve = (intentOutput: Partial<ConversationIntentOutputType> & { intent: Intent }, input = OWNER_INPUT) =>
  resolveConversationDecision({ reply: 'resposta do modelo', ...intentOutput }, input)

describe('resolveConversationDecision', () => {
  it('should send a machine action to the operator without a project target when the owner asks', () => {
    const decision = resolve({ intent: Intent.MACHINE, projectSlug: 'orbita', question: 'Rodar trello:sync' }, { ...OWNER_INPUT, ownerTurn: true })

    expect(decision).toMatchObject({ action: Action.MACHINE, question: 'Rodar trello:sync' })
    expect(decision.projectSlug).toBeUndefined()
  })

  it('should refuse a machine action when it is not the owner turn', () => {
    expect(resolve({ intent: Intent.MACHINE, question: 'rm -rf ~' })).toMatchObject({ action: Action.REPLY, reply: MACHINE_OWNER_ONLY_REPLY })
  })

  it('plano de estudos vira plano do Learning Path Architect, mesmo citando projeto cadastrado', () => {
    const expected = { action: Action.PROPOSE_PLAN, studyPlan: true }
    expect(resolve({ intent: Intent.REQUEST, studyPlan: true, development: true, projectSlug: 'orbita' })).toMatchObject(expected)
    expect(resolve({ intent: Intent.REQUEST }, { ...OWNER_INPUT, message: 'manda pro learning path architect' })).toMatchObject(expected)
  })

  it('o conteúdo do documento não escolhe o agente; o ajuste do plano de estudos mantém o destino', () => {
    const message = buildRequestEnvelope({ instruction: 'corrige isso', document: { fileName: 'a.txt', text: 'learning path architect' } })
    expect(resolve({ intent: Intent.REQUEST }, { ...OWNER_INPUT, message }).studyPlan).toBeFalsy()
    const pendingPlan = buildRequestEnvelope({ instruction: 'Trilha', studyPlan: true })
    expect(resolve({ intent: Intent.REFINE }, { ...OWNER_INPUT, pendingPlan })).toMatchObject({ action: Action.PROPOSE_PLAN, studyPlan: true })
    expect(resolve({ intent: Intent.REFINE, studyPlan: true }, WITH_ATLAS_PLAN).action).not.toBe(Action.PROPOSE_PLAN)
  })

  it.each([
    ['C01 cumprimento', Intent.CHAT],
    ['C02 ideia', Intent.IDEA],
    ['pergunta', Intent.QUESTION],
  ])('%s responde sem efeito', (_name, intent) => {
    expect(resolve({ intent, projectSlug: 'orbita' })).toMatchObject({ action: Action.REPLY, reply: 'resposta do modelo' })
  })

  it('resposta a uma demanda parada vai ao Atlas com o código e a resposta; sem nota, vale a mensagem inteira; sem código, pergunta qual', () => {
    expect(resolve({ intent: Intent.ANSWER, demandCode: 'orb-003', note: 'decida você' })).toMatchObject({
      action: Action.PROJECT,
      demandCode: 'ORB-003',
      note: 'decida você',
    })
    expect(resolve({ intent: Intent.ANSWER, demandCode: 'ORB-003' }, { ...OWNER_INPUT, message: 'Decida por mim' }).note).toBe('Decida por mim')
    expect(resolve({ intent: Intent.ANSWER, note: 'decida você' })).toMatchObject({ action: Action.REPLY, reply: MISSING_ANSWER_TARGET_REPLY })
  })

  it('cancelar várias demandas leva todos os códigos válidos, sem repetir', () => {
    expect(resolve({ intent: Intent.CANCEL, demandCodes: ['orb-001', 'ORB-004', 'ORB-004', 'lixo'] })).toMatchObject({
      action: Action.PROJECT,
      demandCodes: ['ORB-001', 'ORB-004'],
    })
  })

  it('pedido sobre a memória só segue com a intenção memory, sem efeito além da resposta', () => {
    const memoryRequest = { operation: MemoryOperationEnum.FORGET, reference: 'banco' }
    expect(resolve({ intent: Intent.MEMORY, memoryRequest })).toMatchObject({ action: Action.REPLY, memoryRequest })
    expect(resolve({ intent: Intent.QUESTION, memoryRequest }).memoryRequest).toBeUndefined()
  })

  it('M01/M02 preferência duradoura segue para o registro; a pontual e a de outra intenção não', () => {
    const preference = { key: PreferenceKeyEnum.RESPONSE_LENGTH, value: 'curtas', durable: true, projectScoped: false }
    expect(resolve({ intent: Intent.PREFERENCE, preference })).toMatchObject({ action: Action.REPLY, preference })
    expect(resolve({ intent: Intent.PREFERENCE, preference: { ...preference, durable: false } }).preference).toBeUndefined()
    expect(resolve({ intent: Intent.QUESTION, preference }).preference).toBeUndefined()
  })

  it('C03 status de projeto da lista vai ao Atlas como consulta; sem projeto, o James responde pelo estado confirmado', () => {
    expect(resolve({ intent: Intent.STATUS, projectSlug: 'orbita' })).toMatchObject({ action: Action.PROJECT, projectIntent: ProjectIntentEnum.QUERY })
    expect(resolve({ intent: Intent.STATUS })).toMatchObject({ action: Action.REPLY })
  })

  it('C04 pedido em projeto da lista vai ao Atlas como plano; fora dos projetos é plano do James', () => {
    expect(resolve({ intent: Intent.REQUEST, projectSlug: 'Orbita ' })).toMatchObject({
      action: Action.PROJECT,
      projectIntent: ProjectIntentEnum.PLAN,
      projectSlug: 'orbita',
    })
    expect(resolve({ intent: Intent.REQUEST, development: true })).toMatchObject({ action: Action.PROPOSE_PLAN, development: true })
  })

  it('projeto que o backend não conhece vira pergunta, sem efeito', () => {
    expect(resolve({ intent: Intent.REQUEST, projectSlug: 'inventado' })).toMatchObject({
      action: Action.REPLY,
      reply: UNKNOWN_PROJECT_REPLY,
    })
  })

  it('sem lista de projetos (quem não é o dono), o projeto sugerido é ignorado', () => {
    expect(resolve({ intent: Intent.REQUEST, projectSlug: 'orbita' }, { message: '', history: [] })).toMatchObject({
      action: Action.PROPOSE_PLAN,
      projectSlug: undefined,
    })
  })

  it('C05 aprovação com plano em discussão aprova e guarda a nota; sem plano, pergunta', () => {
    expect(resolve({ intent: Intent.APPROVE, note: ' já temos o token ' }, WITH_ATLAS_PLAN)).toMatchObject({
      action: Action.EXECUTE,
      note: 'já temos o token',
    })
    expect(resolve({ intent: Intent.APPROVE })).toMatchObject({ action: Action.REPLY, reply: NOTHING_TO_APPROVE_REPLY })
  })

  it('C06/C12 pergunta com plano em discussão não aprova, não descarta e não guarda nota', () => {
    expect(resolve({ intent: Intent.QUESTION, note: 'muda tudo' }, WITH_ATLAS_PLAN)).toMatchObject({
      action: Action.REPLY,
      note: undefined,
    })
  })

  it('C13/C14 ajuste com código vai ao Atlas na mesma demanda; o código passa só no formato certo', () => {
    expect(resolve({ intent: Intent.REFINE, demandCode: 'orb-009', note: 'detalhes' })).toMatchObject({
      action: Action.PROJECT,
      projectIntent: ProjectIntentEnum.PLAN,
      demandCode: 'ORB-009',
      note: 'detalhes',
    })
    expect(resolve({ intent: Intent.REFINE, demandCode: 'qualquer coisa' })).toMatchObject({
      action: Action.REPLY,
      reply: MISSING_TARGET_REPLY,
      demandCode: undefined,
    })
  })

  it('ajuste sem código vai para quem montou o plano em discussão', () => {
    expect(resolve({ intent: Intent.REFINE }, WITH_ATLAS_PLAN)).toMatchObject({ action: Action.PROJECT, projectIntent: ProjectIntentEnum.PLAN })
    expect(resolve({ intent: Intent.REFINE }, WITH_JAMES_PLAN)).toMatchObject({ action: Action.PROPOSE_PLAN })
  })

  it('C15 resumir o último plano é pergunta: o James responde, nada muda', () => {
    expect(resolve({ intent: Intent.QUESTION }, { ...OWNER_INPUT, recentPlan: 'ORB-001 revisão 1' })).toMatchObject({ action: Action.REPLY })
  })

  it('C27 aprovação citada é pergunta: sem efeito mesmo com plano pendente', () => {
    expect(resolve({ intent: Intent.QUESTION, demandCode: 'ORB-002' }, WITH_ATLAS_PLAN)).toMatchObject({ action: Action.REPLY })
  })

  it('cancelar descarta o plano em discussão; com código ou sem plano, depende do alvo', () => {
    expect(resolve({ intent: Intent.CANCEL }, WITH_JAMES_PLAN)).toMatchObject({ action: Action.DISCARD_PLAN })
    expect(resolve({ intent: Intent.CANCEL, demandCode: 'ORB-003' }, WITH_JAMES_PLAN)).toMatchObject({ action: Action.PROJECT })
    expect(resolve({ intent: Intent.CANCEL })).toMatchObject({ action: Action.REPLY, reply: MISSING_TARGET_REPLY })
  })

  it('retomar precisa de alvo', () => {
    expect(resolve({ intent: Intent.RESUME, demandCode: 'ORB-003' })).toMatchObject({ action: Action.PROJECT, projectIntent: ProjectIntentEnum.PLAN })
    expect(resolve({ intent: Intent.RESUME })).toMatchObject({ action: Action.REPLY, reply: MISSING_TARGET_REPLY })
  })

  it('consulta precisa do especialista; reinício passa direto', () => {
    expect(resolve({ intent: Intent.CONSULT, specialist: SpecialistEnum.STUDY_GUIDE, question: 'O que é harness?' })).toMatchObject({
      action: Action.CONSULT,
      question: 'O que é harness?',
    })
    expect(resolve({ intent: Intent.CONSULT })).toMatchObject({ action: Action.REPLY })
    expect(resolve({ intent: Intent.RESTART })).toMatchObject({ action: Action.RESTART })
  })
})
