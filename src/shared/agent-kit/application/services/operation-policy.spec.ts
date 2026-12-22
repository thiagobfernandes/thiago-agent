import { AgentAccountEnum as Account } from '../../domain/agent-account.enum.js'
import { AgentRoleEnum as Role } from '../../domain/agent-role.enum.js'
import { Operation as Op, policies, classifyRequest, requiresSpecificApproval, type ExecutionPolicy } from '../../domain/operation-policy.js'
import { AgentPermissionModeEnum } from '../../domain/agent-permission-mode.enum.js'
import { AgentToolPresets } from '../../domain/agent-tool.js'
import { routeAccount, routeContextProjectAccount } from './account-router.js'
import { applyPolicy } from './policy-engine.js'

const settings = { AGENT_WORK_PROJECTS: 'orbita,nimbus', ANTHROPIC_MODEL: 'large', AGENT_STANDARD_MODEL: 'medium', AGENT_ECONOMY_MODEL: 'small' }
const policy: ExecutionPolicy = {
  slug: 'orbita',
  operation: Op.Audit,
  professional: true,
  approved: true,
  confidential: true,
  complexity: 'medium',
  repositories: ['orbita-api'],
}
const context = { projectId: 'p', taskId: 't', trelloCardId: 'c', projectAgents: ['developer'], policy }
const def = {
  role: Role.DEVELOPER,
  name: 'dev',
  systemPrompt: '',
  maxTurns: 4,
  permissionMode: AgentPermissionModeEnum.DONT_ASK,
  allowedTools: AgentToolPresets.CODE_WRITE,
}

it.each([
  ['Olá!', Op.Conversation, false],
  ['Como está o deploy do Orbita?', Op.Query, false],
  ['Pesquise referências sobre design', Op.Research, false],
  ['Organize a sprint no Trello', Op.Management, true],
  ['Git fetch nos três repos e compare origin/main sem deploy', Op.Audit, true],
  ['Corrija o backend', Op.Development, true],
  ['Revise o código', Op.Review, true],
  ['Atualize a documentação', Op.Documentation, true],
  ['Configure a infraestrutura', Op.Infrastructure, true],
  ['Prospecte leads locais', Op.Prospecting, true],
] as const)('classifies %s before granting tools', (text, op, card) => {
  expect(classifyRequest(text)).toBe(op)
  expect(policies[op].card).toBe(card)
})

it('routes each stage and never infers work permissions from a name', () => {
  expect(routeAccount(Role.SUPERVISOR, policy, settings)).toMatchObject({ account: Account.WORK, model: 'medium' })
  expect(routeAccount(Role.REVIEWER, policy, settings)).toMatchObject({ account: Account.WORK, model: 'large' })
  expect(routeAccount(Role.FINALIZER, { ...policy, confidential: false }, settings)).toMatchObject({ account: Account.PERSONAL, model: 'small' })
  expect(routeAccount(Role.PROJECT_MANAGER, undefined, settings).account).toBe(Account.PERSONAL)
  expect(routeAccount(Role.DEVELOPER, { ...policy, professional: false, confidential: false }, settings).account).toBe(Account.PERSONAL)
  expect(() => routeAccount(Role.DEVELOPER, { ...policy, slug: 'orbita-copy' }, settings)).toThrow('lista')
  expect(() => routeAccount(Role.DEVELOPER, { ...policy, approved: false }, settings)).toThrow('aprovação')
  expect(() => routeAccount(Role.DEVELOPER, { ...policy, operation: Op.Management }, settings)).toThrow('confidenciais')
})
it('moves planning and review to the support model except on high complexity', () => {
  const supportSettings = { ...settings, AGENT_SUPPORT_MODEL: 'support' }
  expect(routeAccount(Role.SUPERVISOR, policy, supportSettings).model).toBe('support')
  expect(routeAccount(Role.SUPERVISOR, undefined, supportSettings).model).toBe('support')
  expect(routeAccount(Role.REVIEWER, policy, supportSettings).model).toBe('support')
  expect(routeAccount(Role.REVIEWER, { ...policy, complexity: 'high' }, supportSettings).model).toBe('large')
  expect(routeAccount(Role.SUPERVISOR, { ...policy, complexity: 'high' }, supportSettings).model).toBe('large')
  expect(routeAccount(Role.REVIEWER, undefined, supportSettings).model).toBe('large')
  // RM-021: o Developer fica no principal; trocar o modelo dele é experimento separado (model-policy.spec.ts).
  expect(routeAccount(Role.DEVELOPER, policy, supportSettings).model).toBe('large')
})
it('denies writes outside the current task and removes audit write permissions', () => {
  expect(() => applyPolicy(def, context, 'other')).toThrow('cartão')
  expect(() => applyPolicy(def, { ...context, projectAgents: [] }, 't')).toThrow('Agente')
  const tools = applyPolicy(def, context, 't').allowedTools
  expect(tools).toContain('Read(./**)')
  expect(tools.some((t) => /Edit|Write|Bash|Web/.test(t))).toBe(false)
  expect(applyPolicy(def, { ...context, policy: { ...policy, operation: Op.Documentation } }, 't').allowedTools).toContain('Edit(./**/*.md)')
  expect(requiresSpecificApproval('publique em produção')).toBe(true)
  expect(requiresSpecificApproval('implemente sem deploy')).toBe(false)
})

it('runs James on the work account when the conversation is about a listed professional project', () => {
  expect(routeContextProjectAccount(Role.CONVERSATIONAL, { slug: 'orbita', professional: true }, settings).account).toBe(Account.WORK)
  expect(routeContextProjectAccount(Role.CONVERSATIONAL, { slug: 'pessoal', professional: false }, settings).account).toBe(Account.PERSONAL)
  expect(() => routeContextProjectAccount(Role.CONVERSATIONAL, { slug: 'orbita-copy', professional: true }, settings)).toThrow('lista')
  expect(() => routeContextProjectAccount(Role.FINALIZER, { slug: 'orbita', professional: true }, settings)).toThrow('exclusivo do Atlas e do James')
})

it('plans a professional project on the work account only for the Atlas and only for listed projects', () => {
  expect(routeContextProjectAccount(Role.PROJECT_MANAGER, { slug: 'orbita', professional: true }, settings).account).toBe(Account.WORK)
  expect(routeContextProjectAccount(Role.PROJECT_MANAGER, { slug: 'pessoal', professional: false }, settings).account).toBe(Account.PERSONAL)
  expect(() => routeContextProjectAccount(Role.PROJECT_MANAGER, { slug: 'orbita-copy', professional: true }, settings)).toThrow('lista')
  expect(() => routeContextProjectAccount(Role.DEVELOPER, { slug: 'orbita', professional: true }, settings)).toThrow('exclusivo do Atlas')
})

describe('acesso total em tarefa de projeto (AGENT_FULL_ACCESS)', () => {
  const personalContext = { ...context, policy: { ...policy, slug: 'nous', professional: false, confidential: false, operation: Op.Management } }

  it('gives the developer every tool even when the operation grants none', () => {
    expect(applyPolicy(def, personalContext, 't').allowedTools).toEqual([])

    const tools = applyPolicy(def, personalContext, 't', true).allowedTools

    expect(tools).toEqual(['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Bash', 'WebSearch', 'WebFetch'])
  })

  it('also applies to a professional project', () => {
    expect(applyPolicy(def, context, 't', true).allowedTools).toContain('Bash')
  })

  it('still requires the confirmed card, the current task and an agent of the project', () => {
    expect(() => applyPolicy(def, personalContext, 'other', true)).toThrow('cartão')
    expect(() => applyPolicy(def, { ...personalContext, projectAgents: [] }, 't', true)).toThrow('Agente')
    expect(() => applyPolicy(def, { ...personalContext, policy: { ...personalContext.policy, approved: false } }, 't', true)).toThrow('Agente')
  })

  it('keeps the reviewer read-only and the finalizer without tools', () => {
    const reviewer = { ...def, role: Role.REVIEWER }
    const finalizer = { ...def, role: Role.FINALIZER }
    const reviewContext = { ...personalContext, projectAgents: ['reviewer', 'finalizer'] }

    expect(applyPolicy(reviewer, reviewContext, 't', true).allowedTools.some((tool) => /Edit|Write|Bash/.test(tool))).toBe(false)
    expect(applyPolicy(finalizer, reviewContext, 't', true).allowedTools).toEqual([])
  })
})
