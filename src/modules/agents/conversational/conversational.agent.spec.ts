import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { ConversationActionEnum } from './conversation-action.enum.js'
import { ConversationalAgent } from './conversational.agent.js'
import { ConversationalDefinition } from './conversational.definition.js'
import type { ConversationDecisionType } from './conversational.types.js'

function buildConversationalAgent(conversationDecision: ConversationDecisionType) {
  const run = vi.fn(async () => ({ output: conversationDecision, executionId: 'e1', sessionId: 's1', costUsd: 0.002, turns: 1, durationMs: 10 }))
  return { run, conversationalAgent: new ConversationalAgent({ run } as unknown as AgentRuntimePort) }
}

describe('ConversationalAgent', () => {
  it('should send the history, the pending plan and the new message in the prompt when executed', async () => {
    const conversationDecision: ConversationDecisionType = { action: ConversationActionEnum.EXECUTE, reply: 'Fechado, vou começar!' }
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
    expect(result.output).toEqual(conversationDecision)
  })

  it('should mark the start of the conversation and the absence of a plan when there is no history', async () => {
    const { run, conversationalAgent } = buildConversationalAgent({ action: ConversationActionEnum.REPLY, reply: 'Opa, tudo certo!' })

    await conversationalAgent.execute({ message: 'Eaiii', history: [] })

    expect(run).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        prompt: 'Histórico da conversa:\n(início da conversa)\n\nPlano em discussão:\n(nenhum)\n\nNova mensagem do solicitante:\nEaiii',
      }),
    )
  })

  it('should list the registered projects in the prompt when the owner has projects', async () => {
    const { run, conversationalAgent } = buildConversationalAgent({ action: ConversationActionEnum.REPLY, reply: 'Bora!' })

    await conversationalAgent.execute({ message: 'como tá a orbita?', history: [], projects: ['Orbita (ORB)', 'Contexty (CTX)'] })

    expect(run).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ prompt: expect.stringContaining('Projetos cadastrados:\n- Orbita (ORB)\n- Contexty (CTX)') }),
    )
  })

  it('should put the confirmed demand state before the new message so it outranks the history', async () => {
    const { run, conversationalAgent } = buildConversationalAgent({ action: ConversationActionEnum.REPLY, reply: 'Pendente.' })

    await conversationalAgent.execute({ message: 'já está no Trello?', history: [], demandStatus: 'ORB-001 · Trello: criação do cartão pendente' })

    expect(run).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        prompt: expect.stringMatching(/Estado confirmado das demandas[^\n]*:\nORB-001 · Trello: criação do cartão pendente[\s\S]*Nova mensagem do solicitante/),
      }),
    )
  })

  it('should describe the project action with its intents when the system prompt is built', () => {
    const systemPrompt = ConversationalDefinition.systemPrompt

    expect(systemPrompt).toContain("- 'project':")
    expect(systemPrompt).toContain("'plan'")
    expect(systemPrompt).toContain("'query'")
  })

  it('should introduce itself as James and describe the restart action when the system prompt is built', () => {
    const systemPrompt = ConversationalDefinition.systemPrompt

    expect(systemPrompt).toContain('Você é o James')
    expect(systemPrompt).not.toMatch(/nous/i)
    expect(systemPrompt).toContain("- 'restart':")
  })
})
