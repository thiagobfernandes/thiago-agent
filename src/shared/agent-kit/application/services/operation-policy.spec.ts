import { AgentAccountEnum as Account } from '../../domain/agent-account.enum.js'
import { AgentRoleEnum as Role } from '../../domain/agent-role.enum.js'
import { Operation as Op, policies, classifyRequest, requiresSpecificApproval, isValidationPath, type ExecutionPolicy } from '../../domain/operation-policy.js'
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
  ['Quero uma imagem de marketing do Contexty sobre o atendimento', Op.VisualAsset, true],
  ['Crie um banner para o Instagram', Op.VisualAsset, true],
  ['Crie o endpoint de upload de imagem', Op.Development, true],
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

it('gives the visual piece none of the task tools, so it cannot swap generation for a terminal montage', () => {
  const hermes = { name: 'pedir_ao_hermes' } as never
  const visualContext = { ...context, projectTools: { developer: [hermes] }, policy: { ...policy, operation: Op.VisualAsset } }

  expect(applyPolicy({ ...def, generatesImages: true }, visualContext, 't').customTools).toEqual([])
  expect(applyPolicy(def, visualContext, 't').customTools).toEqual([hermes])
  const finalizer = { ...def, role: Role.FINALIZER }
  const finalizerContext = { ...visualContext, projectAgents: [Role.FINALIZER], projectTools: { finalizer: [hermes] } }
  expect(applyPolicy(finalizer, finalizerContext, 't').customTools).toEqual([])
  expect(applyPolicy(finalizer, { ...finalizerContext, policy }, 't').customTools).toEqual([hermes])
})

it('runs James on the work account when the conversation is about a listed professional project', () => {
  expect(routeContextProjectAccount(Role.CONVERSATIONAL, { slug: 'orbita', professional: true }, settings).account).toBe(Account.WORK)
  expect(routeContextProjectAccount(Role.CONVERSATIONAL, { slug: 'pessoal', professional: false }, settings).account).toBe(Account.PERSONAL)
  expect(() => routeContextProjectAccount(Role.CONVERSATIONAL, { slug: 'orbita-copy', professional: true }, settings)).toThrow('lista')
  expect(() => routeContextProjectAccount(Role.FINALIZER, { slug: 'orbita', professional: true }, settings)).toThrow(
    'exclusivo do Atlas, do James, do operador da máquina e do leitor',
  )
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

describe('validação (QA)', () => {
  it.each([
    'Valide a transcrição de áudio entregue na NOUS-012, nenhum áudio vai para terceiros',
    'Atlas, teste o login de ponta a ponta',
    'quero que você valide o fluxo de restart',
    'rode os testes e me diga o que quebrou',
  ])('classifies %s as validation', (text) => {
    expect(classifyRequest(text)).toBe(Op.Validation)
  })

  it.each([
    ['crie testes automatizados para o parser', Op.Development],
    ['corrija o bug do áudio e teste', Op.Development],
    ['valide e publique em produção', Op.Infrastructure],
    ['valide e apague os dados antigos', Op.Management],
  ])('keeps %s out of validation', (text, operation) => {
    expect(classifyRequest(text)).toBe(operation)
  })

  it('ignores the words in the middle of a described plan', () => {
    expect(classifyRequest('Login\nCritério: testar o login com usuário inválido')).not.toBe(Op.Validation)
  })

  it('gives the developer read, commands and writes only in the validation folders; reviewer stays read-only', () => {
    const validation = { ...context, policy: { ...policy, operation: Op.Validation }, projectAgents: ['developer', 'reviewer'] }
    const tools = applyPolicy(def, validation, 't').allowedTools
    expect(tools).toEqual(expect.arrayContaining(['Read(./**)', 'Bash', 'Write(./docs/validacao/**)', 'Edit(./storage/validation/**)']))
    expect(tools).not.toContain('Write(./**)')
    expect(applyPolicy({ ...def, role: Role.REVIEWER }, validation, 't').allowedTools.some((tool) => /Write|Edit|Bash/.test(tool))).toBe(false)
  })

  it('accepts only report paths inside the validation folders', () => {
    expect(isValidationPath('docs/validacao/nous-013.md')).toBe(true)
    expect(isValidationPath('/ws/nous/storage/validation/a.ogg')).toBe(true)
    expect(isValidationPath('src/a.ts')).toBe(false)
    expect(isValidationPath('docs/validacao/../../src/a.ts')).toBe(false)
  })
})

it('should keep the bulk reader read-only in its folder, inside or outside a project', () => {
  const reader = { ...def, role: Role.BULK_READER, name: 'bulk-reader', customTools: [{ name: 'x', description: 'x', input: {}, handle: async () => 'x' }] }

  for (const scope of [{}, context]) {
    const scoped = applyPolicy(reader, scope, 't')
    expect(scoped.allowedTools).toEqual(['Read(./**)', 'Glob(./**)', 'Grep(./**)'])
    expect(scoped.customTools).toEqual([])
  }
})

it('should let the machine operator run only the asked commands for any agent, inside or outside a task', () => {
  const operator = {
    ...def,
    role: Role.MACHINE_OPERATOR,
    name: 'machine-task-operator',
    allowedTools: AgentToolPresets.READ_ONLY,
    commandAllowlist: ['ls /tmp'],
  }

  expect(applyPolicy(operator, {}, undefined).allowedTools).toContain('Bash')
  expect(applyPolicy(operator, { projectId: 'p', policy }, 'other').allowedTools).toContain('Bash')
  expect(() => applyPolicy({ ...operator, commandAllowlist: undefined }, context, 't')).toThrow('comandos validados')
})

it('should keep the bulk reader on the economy model and on the account of the asking stage', () => {
  expect(routeAccount(Role.BULK_READER, { ...policy, complexity: 'high', operation: Op.Development }, settings)).toMatchObject({
    account: Account.WORK,
    model: 'small',
  })
  expect(routeContextProjectAccount(Role.BULK_READER, { slug: 'orbita', professional: true }, settings).account).toBe(Account.WORK)
})
