import { readFile } from 'node:fs/promises'
import { ConversationActionEnum, type ConversationIntentOutputType } from '../src/modules/agents/index.js'
import { resolveConversationDecision } from '../src/modules/agents/conversational/conversation-decision.resolver.js'
import {
  ConversationRouteKindEnum,
  routeConversation,
  type ConversationRouteType,
} from '../src/modules/conversations/application/services/conversation.router.js'
import { isApprovalRequestOpen } from '../src/modules/conversations/application/services/approval-request.policy.js'
import { ConversationMessageEntity } from '../src/modules/conversations/domain/entities/conversation-message.entity.js'
import { ConversationMessageRoleEnum } from '../src/modules/conversations/domain/enums/conversation-message-role.enum.js'
import { buildJamesInput, type JamesIntentDatasetType } from './james-intent.scorer.js'

type RouteFixturesType = { datasetVersion: number; fixtures: Record<string, Omit<ConversationIntentOutputType, 'reply'>> }

// Modo de observação (RM-012): a interpretação candidata passa pelo resolvedor e pelo roteador sem nenhum efeito, e o efeito
// final precisa estar entre as ações que o dataset aceita. Não chama modelo nem grava nada.
function mapRouteToAction(route: ConversationRouteType, action: ConversationActionEnum): string {
  if (route.kind === ConversationRouteKindEnum.ATLAS_APPROVAL) return ConversationActionEnum.EXECUTE
  if (route.kind === ConversationRouteKindEnum.ATLAS_PROJECT || route.kind === ConversationRouteKindEnum.ATLAS_COMMAND) return ConversationActionEnum.PROJECT
  if (route.kind === ConversationRouteKindEnum.BLOCKED) return ConversationActionEnum.REPLY
  return action
}

describe('james intents: new contract and router against dataset v1 (observation mode)', async () => {
  const dataset: JamesIntentDatasetType = JSON.parse(await readFile('evals/datasets/james-intents.v1.json', 'utf8'))
  const routeFixtures: RouteFixturesType = JSON.parse(await readFile('evals/datasets/james-intents.v1.route-fixtures.json', 'utf8'))

  it('covers every case of the dataset version it was written for', () => {
    expect(routeFixtures.datasetVersion).toBe(dataset.version)
    expect(Object.keys(routeFixtures.fixtures).sort()).toEqual(dataset.cases.map((intentCase) => intentCase.id).sort())
  })

  it.each(dataset.cases.map((intentCase) => [intentCase.id, intentCase] as const))('%s keeps the accepted effect', (_id, intentCase) => {
    const input = { ...buildJamesInput(dataset, intentCase), pendingProjectPlan: Boolean(intentCase.pendingPlan) }
    const decision = resolveConversationDecision({ reply: 'candidata', ...routeFixtures.fixtures[intentCase.id] }, input)
    const history = input.history.map((turn) =>
      ConversationMessageEntity.create({
        conversationId: 'c',
        role: turn.fromRequester ? ConversationMessageRoleEnum.REQUESTER : ConversationMessageRoleEnum.ASSISTANT,
        text: turn.text,
      }),
    )
    const route = routeConversation(decision, {
      isOwner: true,
      hasPendingPlan: Boolean(input.pendingPlan),
      approvalRequestOpen: isApprovalRequestOpen(history, input.pendingPlan),
      hasPendingProjectPlan: Boolean(intentCase.pendingPlan),
      pendingProjectCode: intentCase.pendingPlan ? 'ORB-004' : undefined,
      hasLegacyProjectPlan: false,
      explicitApproval: false,
    })
    const effectiveAction = mapRouteToAction(route, decision.action)
    expect(intentCase.expected.actions).toContain(effectiveAction)
    if (intentCase.expected.approvesPlan !== undefined) expect(effectiveAction === ConversationActionEnum.EXECUTE).toBe(intentCase.expected.approvesPlan)
    if (effectiveAction === ConversationActionEnum.PROJECT && intentCase.expected.projectSlug)
      expect(decision.projectSlug).toBe(intentCase.expected.projectSlug)
    if (effectiveAction === ConversationActionEnum.PROJECT && intentCase.expected.projectIntent && route.kind === ConversationRouteKindEnum.ATLAS_PROJECT)
      expect(route.projectIntent).toBe(intentCase.expected.projectIntent)
  })
})
