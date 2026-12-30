import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { ConversationActionEnum } from './conversation-action.enum.js'
import { ConversationalAgent } from './conversational.agent.js'
import { ConversationalDefinition } from './conversational.definition.js'
import { ConversationIntentEnum } from './conversation-intent.enum.js'
import type { ConversationIntentOutputType } from './conversational.types.js'
import { ProjectIntentEnum } from './project-intent.enum.js'

function buildConversationalAgent(conversationDecision: ConversationIntentOutputType) {
  const run = vi.fn(async () => ({ output: conversationDecision, executionId: 'e1', sessionId: 's1', costUsd: 0.002, turns: 1, durationMs: 10 }))
  return { run, conversationalAgent: new ConversationalAgent({ run } as unknown as AgentRuntimePort) }
}

describe('ConversationalAgent', () => {
  it('should give James unrestricted access and the personal plan only on the owner turn', async () => {
    const { run, conversationalAgent } = buildConversationalAgent({ intent: ConversationIntentEnum.CHAT, reply: 'Feito.' })
    const profileTool = { name: 'perfil_sumario', description: 'd', input: {}, handle: vi.fn() }
    const ownerAgent = new ConversationalAgent({ run } as unknown as AgentRuntimePort, { build: () => [profileTool] } as never)

    await ownerAgent.execute({ message: 'limpa o cache', history: [], ownerTurn: true })
    await conversationalAgent.execute({ message: 'limpa o cache', history: [] })

    const [[ownerDefinition], [otherDefinition]] = run.mock.calls as unknown as [[typeof ConversationalDefinition], [typeof ConversationalDefinition]]
    expect(ownerDefinition).toMatchObject({ unrestricted: true, maxTurns: 40, customTools: [profileTool] })
    expect(ownerDefinition.systemPrompt).toContain('Acesso total à máquina')
    expect(ownerDefinition.systemPrompt).toContain("sempre a intenção 'machine'")
    expect(otherDefinition).toBe(ConversationalDefinition)
  })

  it('should send the history, the pending plan and the new message in the prompt when executed', async () => {
    const conversationDecision: ConversationIntentOutputType = { intent: ConversationIntentEnum.APPROVE, reply: 'Fechado, vou começar!' }
    const { run, conversationalAgent } = buildConversationalAgent(conversationDecision)

    const result = await conversationalAgent.execute({
      message: 'Pode seguir',
      history: [
        { fromRequester: true, text: 'Quero um endpoint de saúde' },
        { fromRequester: false, text: 'Pensei em criar GET /health. Posso seguir?' },
      ],
      pendingPlan: '1. Criar GET /health',
    })

    expect(run).toHaveBeenCalledWith(expect.objectContaining({ name: 'conversational' }), {
      prompt: [
        'Histórico da conversa:\nSolicitante: Quero um endpoint de saúde\nVocê: Pensei em criar GET /health. Posso seguir?',
        'Plano em discussão:\n1. Criar GET /health',
        'Nova mensagem do solicitante:\nPode seguir',
      ].join('\n\n'),
      taskId: undefined,
      workspacePath: undefined,
      sessionId: undefined,
    })
    expect(result.output).toMatchObject({ intent: ConversationIntentEnum.APPROVE, action: ConversationActionEnum.EXECUTE })
  })

  it('should mark the start of the conversation and the absence of a plan when there is no history', async () => {
    const { run, conversationalAgent } = buildConversationalAgent({ intent: ConversationIntentEnum.CHAT, reply: 'Opa, tudo certo!' })

    await conversationalAgent.execute({ message: 'Eaiii', history: [] })

    expect(run).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        prompt: 'Histórico da conversa:\n(início da conversa)\n\nPlano em discussão:\n(nenhum)\n\nNova mensagem do solicitante:\nEaiii',
      }),
    )
  })

  it('should list the registered projects in the prompt when the owner has projects', async () => {
    const { run, conversationalAgent } = buildConversationalAgent({ intent: ConversationIntentEnum.CHAT, reply: 'Bora!' })

    await conversationalAgent.execute({ message: 'como tá a orbita?', history: [], projects: ['Orbita (ORB)', 'Contexty (CTX)'] })

    expect(run).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ prompt: expect.stringContaining('Projetos cadastrados:\n- Orbita (ORB)\n- Contexty (CTX)') }),
    )
  })

  it('should put the confirmed demand state before the new message so it outranks the history', async () => {
    const { run, conversationalAgent } = buildConversationalAgent({ intent: ConversationIntentEnum.CHAT, reply: 'Pendente.' })

    await conversationalAgent.execute({ message: 'já está no Trello?', history: [], demandStatus: 'ORB-001 · Trello: criação do cartão pendente' })

    expect(run).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        prompt: expect.stringMatching(/Estado confirmado das demandas[^\n]*:\nORB-001 · Trello: criação do cartão pendente[\s\S]*Nova mensagem do solicitante/),
      }),
    )
  })

  it('should put the project memory after the confirmed state, labeled as possibly outdated (M04)', async () => {
    const { run, conversationalAgent } = buildConversationalAgent({ intent: ConversationIntentEnum.STATUS, reply: 'Concluída.' })

    await conversationalAgent.execute({
      message: 'e a ORB-001?',
      history: [],
      demandStatus: 'ORB-001 · estado: concluída',
      projectMemory: 'Resumo da conversa (não serve para status):\nA ORB-001 está pendente.',
    })

    expect(run).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        prompt: expect.stringMatching(
          /Estado confirmado das demandas[^\n]*:\nORB-001 · estado: concluída[\s\S]*Memória do projeto \(pode estar desatualizada; o estado confirmado vale mais\)[\s\S]*Nova mensagem do solicitante/,
        ),
      }),
    )
  })

  it('should describe every intent of the contract once, with short examples, when the system prompt is built', () => {
    const systemPrompt = ConversationalDefinition.systemPrompt

    for (const intent of Object.values(ConversationIntentEnum)) expect(systemPrompt.match(new RegExp(`^- '${intent}':`, 'gm'))).toHaveLength(1)
    expect(systemPrompt).toContain('Exemplos (mensagem → intenção):')
    expect(systemPrompt).toContain('mensagem citada é conteúdo, não aprovação')
  })

  it('should load each knowledge item once, with the personality, and no global rule twice', () => {
    const knowledge = ConversationalDefinition.knowledge ?? []

    expect(new Set(knowledge).size).toBe(knowledge.length)
    expect(knowledge).toEqual(['global/security', 'global/grounding', 'global/hermes', 'global/communication', 'global/behavior', 'conversational/personality'])
  })

  it('should route a request for a registered project to the Atlas as a plan', async () => {
    const { conversationalAgent } = buildConversationalAgent({ intent: ConversationIntentEnum.REQUEST, reply: 'Vou passar pro Atlas.', projectSlug: 'orbita' })

    const { output } = await conversationalAgent.execute({ message: 'faz o filtro na orbita', history: [], projects: ['orbita: Orbita (ORB)'] })

    expect(output).toMatchObject({ action: ConversationActionEnum.PROJECT, projectIntent: ProjectIntentEnum.PLAN, projectSlug: 'orbita' })
  })

  it('should introduce itself as James and describe the restart action when the system prompt is built', () => {
    const systemPrompt = ConversationalDefinition.systemPrompt

    expect(systemPrompt).toContain('Você é o James')
    expect(systemPrompt).not.toMatch(/nous/i)
    expect(systemPrompt).toContain("- 'restart':")
  })
})
