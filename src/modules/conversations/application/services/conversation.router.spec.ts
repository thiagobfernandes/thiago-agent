import { ConversationActionEnum as Action, ConversationIntentEnum as Intent, ProjectIntentEnum } from '../../../agents/index.js'
import type { ConversationDecisionType } from '../../../agents/index.js'
import {
  ConversationRouteKindEnum as Route,
  NOT_AUTHORIZED_REPLY,
  routeBeforeInterpretation,
  routeConversation,
  type ConversationRouteContextType,
} from './conversation.router.js'

const OWNER: ConversationRouteContextType = {
  isOwner: true,
  hasPendingPlan: false,
  hasPendingProjectPlan: false,
  approvalRequestOpen: false,
  hasLegacyProjectPlan: false,
  explicitApproval: false,
}
const WITH_ATLAS_PLAN: ConversationRouteContextType = {
  ...OWNER,
  hasPendingPlan: true,
  hasPendingProjectPlan: true,
  approvalRequestOpen: true,
  pendingProjectCode: 'ORB-001',
}
const decision = (fields: Partial<ConversationDecisionType> & { action: Action }): ConversationDecisionType => ({ reply: 'ok', ...fields })

describe('routeConversation', () => {
  it('should apply replies, ideas and questions without touching the Atlas', () => {
    expect(routeConversation(decision({ action: Action.REPLY, intent: Intent.IDEA }), WITH_ATLAS_PLAN)).toEqual({ kind: Route.APPLY })
    expect(routeConversation(decision({ action: Action.REPLY, intent: Intent.QUESTION }), WITH_ATLAS_PLAN)).toEqual({ kind: Route.APPLY })
  })

  it('should send an approval of the pending Atlas plan to the Atlas approval policy, and refuse it for anyone else', () => {
    expect(routeConversation(decision({ action: Action.EXECUTE, intent: Intent.APPROVE }), WITH_ATLAS_PLAN)).toEqual({
      kind: Route.ATLAS_APPROVAL,
      note: undefined,
    })
    expect(routeConversation(decision({ action: Action.EXECUTE }), { ...WITH_ATLAS_PLAN, isOwner: false })).toEqual({
      kind: Route.BLOCKED,
      reply: NOT_AUTHORIZED_REPLY,
    })
  })

  it('should block an approval that cites a code other than the pending plan and explain the ambiguity', () => {
    const route = routeConversation(decision({ action: Action.EXECUTE, intent: Intent.APPROVE, demandCode: 'ORB-009' }), WITH_ATLAS_PLAN)
    expect(route).toMatchObject({ kind: Route.BLOCKED })
    expect(route.kind === Route.BLOCKED && route.reply).toMatch(/ORB-009.*ORB-001.*Nada foi aprovado/)
    expect(routeConversation(decision({ action: Action.EXECUTE, demandCode: 'ORB-001' }), WITH_ATLAS_PLAN)).toEqual({
      kind: Route.ATLAS_APPROVAL,
      note: undefined,
    })
  })

  it('should ask for a short confirmation instead of approving when the last question of the James was another one (C29)', () => {
    const route = routeConversation(decision({ action: Action.EXECUTE, intent: Intent.APPROVE }), { ...WITH_ATLAS_PLAN, approvalRequestOpen: false })
    expect(route).toMatchObject({ kind: Route.BLOCKED })
    expect(route.kind === Route.BLOCKED && route.reply).toMatch(/era pra aprovar o plano ORB-001\?.*nada foi aprovado/)
    expect(routeConversation(decision({ action: Action.EXECUTE }), { ...OWNER, hasPendingPlan: true })).toMatchObject({ kind: Route.BLOCKED })
  })

  it('should carry the approval note to the Atlas', () => {
    expect(routeConversation(decision({ action: Action.EXECUTE, intent: Intent.APPROVE, note: 'já temos o token' }), WITH_ATLAS_PLAN)).toEqual({
      kind: Route.ATLAS_APPROVAL,
      note: 'já temos o token',
    })
  })

  it('should route project decisions with the intent and slug the James chose', () => {
    expect(routeConversation(decision({ action: Action.PROJECT, projectIntent: ProjectIntentEnum.QUERY, projectSlug: 'orbita' }), OWNER)).toEqual({
      kind: Route.ATLAS_PROJECT,
      projectIntent: ProjectIntentEnum.QUERY,
      projectSlug: 'orbita',
    })
  })

  it('should turn the owner deploy request into the Atlas deploy command', () => {
    expect(routeConversation(decision({ action: Action.PROJECT, intent: Intent.DEPLOY, demandCode: 'NOUS-040' }), OWNER)).toEqual({
      kind: Route.ATLAS_COMMAND,
      command: 'sobe NOUS-040',
    })
  })

  it('should send the owner answer to a stopped demand and a multi cancel as Atlas commands', () => {
    expect(routeConversation(decision({ action: Action.PROJECT, intent: Intent.ANSWER, demandCode: 'ORB-003', note: 'decida você' }), OWNER)).toEqual({
      kind: Route.ATLAS_COMMAND,
      command: 'responde ORB-003: decida você',
    })
    expect(routeConversation(decision({ action: Action.PROJECT, intent: Intent.CANCEL, demandCodes: ['ORB-001', 'ORB-004'] }), OWNER)).toEqual({
      kind: Route.ATLAS_COMMAND,
      command: 'cancela ORB-001 ORB-004',
    })
  })

  it('should turn resume and cancel with a known target into the canonical Atlas command, only for the owner', () => {
    expect(routeConversation(decision({ action: Action.PROJECT, intent: Intent.RESUME, demandCode: 'ORB-003' }), OWNER)).toEqual({
      kind: Route.ATLAS_COMMAND,
      command: 'retoma ORB-003',
    })
    expect(routeConversation(decision({ action: Action.PROJECT, intent: Intent.CANCEL, demandCode: 'ORB-003' }), OWNER)).toEqual({
      kind: Route.ATLAS_COMMAND,
      command: 'cancela ORB-003',
    })
    expect(routeConversation(decision({ action: Action.DISCARD_PLAN, intent: Intent.CANCEL }), WITH_ATLAS_PLAN)).toEqual({
      kind: Route.ATLAS_COMMAND,
      command: 'cancela',
    })
    expect(routeConversation(decision({ action: Action.DISCARD_PLAN, intent: Intent.CANCEL }), OWNER)).toEqual({ kind: Route.APPLY })
    expect(routeConversation(decision({ action: Action.PROJECT, intent: Intent.RESUME, demandCode: 'ORB-003' }), { ...OWNER, isOwner: false })).toMatchObject({
      kind: Route.ATLAS_PROJECT,
    })
  })

  it('should send a development proposal outside the listed projects to the Atlas, and keep personal plans with the James', () => {
    expect(routeConversation(decision({ action: Action.PROPOSE_PLAN, development: true }), OWNER)).toEqual({ kind: Route.ATLAS_PROPOSAL })
    expect(routeConversation(decision({ action: Action.PROPOSE_PLAN }), OWNER)).toEqual({ kind: Route.APPLY })
    expect(routeConversation(decision({ action: Action.PROPOSE_PLAN, development: true }), { ...OWNER, isOwner: false })).toEqual({ kind: Route.APPLY })
  })

  it('should follow a legacy project plan through the Atlas by the intent, not by words in the message', () => {
    const legacy = { ...OWNER, hasLegacyProjectPlan: true, hasPendingPlan: true, approvalRequestOpen: true }
    expect(routeConversation(decision({ action: Action.PROPOSE_PLAN, intent: Intent.REFINE }), legacy)).toEqual({
      kind: Route.ATLAS_LEGACY_PLAN,
      approve: false,
    })
    expect(routeConversation(decision({ action: Action.EXECUTE, intent: Intent.APPROVE }), legacy)).toEqual({ kind: Route.ATLAS_LEGACY_PLAN, approve: true })
    expect(routeConversation(decision({ action: Action.REPLY, intent: Intent.QUESTION }), legacy)).toEqual({ kind: Route.APPLY })
  })
})

describe('routeBeforeInterpretation', () => {
  it('should only take the fixed approval phrase of a legacy project plan from the owner before the James', () => {
    expect(routeBeforeInterpretation({ ...OWNER, hasLegacyProjectPlan: true, explicitApproval: true })).toEqual({
      kind: Route.ATLAS_LEGACY_PLAN,
      approve: true,
    })
    expect(routeBeforeInterpretation({ ...OWNER, hasLegacyProjectPlan: true })).toBeUndefined()
    expect(routeBeforeInterpretation({ ...OWNER, explicitApproval: true })).toBeUndefined()
    expect(routeBeforeInterpretation({ ...OWNER, hasLegacyProjectPlan: true, explicitApproval: true, isOwner: false })).toBeUndefined()
  })
})
