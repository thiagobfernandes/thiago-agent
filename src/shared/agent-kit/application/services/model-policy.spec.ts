import { AgentAccountEnum as Account } from '../../domain/agent-account.enum.js'
import { AgentRoleEnum as Role } from '../../domain/agent-role.enum.js'
import { ModelDecisionReasonEnum as Reason, ModelPolicyEnum } from '../../domain/model-decision.type.js'
import { Operation as Op, type ExecutionPolicy } from '../../domain/operation-policy.js'
import { routeAccount } from './account-router.js'

const settings = {
  AGENT_WORK_PROJECTS: 'orbita',
  ANTHROPIC_MODEL: 'principal',
  AGENT_STANDARD_MODEL: 'intermediate',
  AGENT_SUPPORT_MODEL: 'support',
  AGENT_ECONOMY_MODEL: 'economy',
}
const buildScope = (overrides: Partial<ExecutionPolicy>): ExecutionPolicy => ({
  slug: 'orbita',
  operation: Op.Development,
  professional: true,
  confidential: true,
  approved: true,
  complexity: 'medium',
  repositories: ['orbita-api'],
  ...overrides,
})
const modelsFor = (scope: ExecutionPolicy, modelSettings: Partial<typeof settings> & Record<string, unknown> = {}) =>
  Object.fromEntries(
    [Role.SUPERVISOR, Role.DEVELOPER, Role.REVIEWER, Role.DOCUMENTATION].map((role) => [
      role,
      routeAccount(role, scope, { ...settings, ...modelSettings }).model,
    ]),
  )

describe('model policy by complexity and risk (RM-021)', () => {
  it.each([
    ['alteração textual simples', buildScope({ operation: Op.Documentation, complexity: 'low' }), { supervisor: 'support', reviewer: 'support' }],
    ['ajuste com API e testes', buildScope({ complexity: 'medium' }), { supervisor: 'support', reviewer: 'support' }],
    ['migração complexa', buildScope({ complexity: 'high' }), { supervisor: 'principal', reviewer: 'principal' }],
    ['envio externo de baixa complexidade', buildScope({ complexity: 'low', externalEffect: true }), { supervisor: 'principal', reviewer: 'principal' }],
    [
      'envio externo em projeto pessoal',
      buildScope({ complexity: 'low', externalEffect: true, professional: false, confidential: false, slug: 'caderno' }),
      { supervisor: 'support', reviewer: 'support' },
    ],
  ])('%s: plano e revisão conforme o esforço e a política de risco da conta', (_case, scope, expected) => {
    expect(modelsFor(scope)).toEqual({ ...expected, developer: 'principal', documentation: 'principal' })
  })

  it('keeps Developer and Documentation on the principal model unless the separate experiment is on, and never on the economy model', () => {
    const experiment = { AGENT_DEVELOPER_MODEL_BY_COMPLEXITY: true }
    expect(modelsFor(buildScope({ complexity: 'low' }), experiment)).toMatchObject({ developer: 'intermediate', documentation: 'intermediate' })
    expect(modelsFor(buildScope({ complexity: 'high' }), experiment)).toMatchObject({ developer: 'principal' })
    expect(modelsFor(buildScope({ complexity: 'low', externalEffect: true }), experiment)).toMatchObject({ developer: 'principal' })
  })

  it('records whether the complexity came from the approved plan or from the operation default', () => {
    expect(routeAccount(Role.SUPERVISOR, buildScope({ complexitySource: 'plan' }), settings).decision.complexitySource).toBe('plan')
    expect(routeAccount(Role.SUPERVISOR, buildScope({ complexity: 'high', complexitySource: 'operation' }), settings).decision).toMatchObject({
      complexitySource: 'operation',
      reason: Reason.PRINCIPAL_BY_COMPLEXITY,
    })
  })

  it('records the decision and turns the new policy off with AGENT_MODEL_POLICY=principal', () => {
    expect(routeAccount(Role.REVIEWER, buildScope({}), settings).decision).toEqual({
      policy: ModelPolicyEnum.COMPLEXITY,
      complexity: 'medium',
      reason: Reason.SUPPORT_BY_COMPLEXITY,
    })
    expect(routeAccount(Role.REVIEWER, buildScope({ externalEffect: true }), settings).decision.reason).toBe(Reason.RISK_ELEVATED)
    const disabled = { AGENT_MODEL_POLICY: ModelPolicyEnum.PRINCIPAL }
    expect(modelsFor(buildScope({ complexity: 'low' }), disabled)).toEqual({
      supervisor: 'principal',
      developer: 'principal',
      reviewer: 'principal',
      documentation: 'principal',
    })
    expect(routeAccount(Role.CONVERSATIONAL, undefined, { ...settings, ...disabled }, true).model).toBe('economy')
  })

  it('never relaxes authorization: account, approval and project list come before the model', () => {
    for (const modelPolicy of Object.values(ModelPolicyEnum)) {
      const policySettings = { ...settings, AGENT_MODEL_POLICY: modelPolicy }
      expect(() => routeAccount(Role.DEVELOPER, buildScope({ complexity: 'low', approved: false }), policySettings)).toThrow('aprovação')
      expect(() => routeAccount(Role.REVIEWER, buildScope({ complexity: 'low', slug: 'fora' }), policySettings)).toThrow('lista')
      expect(routeAccount(Role.SUPERVISOR, buildScope({ complexity: 'low' }), policySettings).account).toBe(Account.WORK)
    }
  })

  it('keeps economy definitions on the economy model except on high complexity, and honours a definition model', () => {
    expect(routeAccount(Role.DEVELOPER, buildScope({ complexity: 'medium' }), settings, true).model).toBe('economy')
    expect(routeAccount(Role.DEVELOPER, buildScope({ complexity: 'high' }), settings, true).model).toBe('principal')
    expect(routeAccount(Role.FINALIZER, undefined, settings, false, 'finalizer-model').decision.reason).toBe(Reason.DEFINITION_MODEL)
  })
})
