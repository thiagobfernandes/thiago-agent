import { ConversationActionEnum as Action, ConversationIntentEnum as Intent, ProjectIntentEnum } from '../../../agents/index.js'
import type { ConversationDecisionType } from '../../../agents/index.js'
import { buildApprovalConfirmationReply } from './approval-request.policy.js'

export enum ConversationRouteKindEnum {
  // Plano do Atlas em discussão + aceite do dono: a aprovação passa pela política única do Atlas.
  ATLAS_APPROVAL = 'atlas_approval',
  // Plano antigo do James que na verdade é trabalho de projeto: aceite ou ajuste seguem pelo Atlas.
  ATLAS_LEGACY_PLAN = 'atlas_legacy_plan',
  ATLAS_PROJECT = 'atlas_project',
  // Intenção de controle com alvo conhecido vira o comando canônico do Atlas, que valida dono, alvo e estado.
  ATLAS_COMMAND = 'atlas_command',
  // Pedido de desenvolvimento fora dos projetos citados: o Atlas resolve o projeto; sem resposta dele, vale o plano do James.
  ATLAS_PROPOSAL = 'atlas_proposal',
  BLOCKED = 'blocked',
  APPLY = 'apply',
}

export type ConversationRouteType =
  | { kind: ConversationRouteKindEnum.ATLAS_APPROVAL; note?: string }
  | { kind: ConversationRouteKindEnum.ATLAS_LEGACY_PLAN; approve: boolean }
  | { kind: ConversationRouteKindEnum.ATLAS_PROJECT; projectIntent: ProjectIntentEnum; projectSlug?: string }
  | { kind: ConversationRouteKindEnum.ATLAS_COMMAND; command: string }
  | { kind: ConversationRouteKindEnum.ATLAS_PROPOSAL }
  | { kind: ConversationRouteKindEnum.BLOCKED; reply: string }
  | { kind: ConversationRouteKindEnum.APPLY }

export type ConversationRouteContextType = {
  isOwner: boolean
  pendingProjectCode?: string
  hasPendingPlan: boolean
  hasPendingProjectPlan: boolean
  // O pedido de aprovação ainda é a última coisa que o James perguntou (isApprovalRequestOpen).
  approvalRequestOpen: boolean
  // Plano salvo pelo James antes do Atlas existir e que descreve trabalho de projeto (cartão, código, skills...).
  hasLegacyProjectPlan: boolean
  // Frase fixa de aprovação ("pode seguir", "aprovo"), conferida no texto inteiro.
  explicitApproval: boolean
  // Mensagem original: a resposta a uma tarefa parada segue inteira, sem o resumo do modelo.
  text?: string
}

export const NOT_AUTHORIZED_REPLY = 'Ainda não autorizei a execução. Confira o plano e o código da demanda.'

// Antes do James só passa comando completo e conferido no texto inteiro: a frase fixa de aprovação de um plano antigo de projeto.
export function routeBeforeInterpretation(context: ConversationRouteContextType): ConversationRouteType | undefined {
  if (context.isOwner && context.hasLegacyProjectPlan && context.explicitApproval) return { kind: ConversationRouteKindEnum.ATLAS_LEGACY_PLAN, approve: true }
  return undefined
}

// Único ponto que escolhe o caminho com efeitos de uma mensagem já interpretada pelo James. Cada evento sai daqui com uma rota.
export function routeConversation(decision: ConversationDecisionType, context: ConversationRouteContextType): ConversationRouteType {
  const conflict = findApprovalConflict(decision, context)
  if (conflict) return { kind: ConversationRouteKindEnum.BLOCKED, reply: conflict }
  // Aceite do modelo quando a última pergunta do James era outra: na dúvida, confirmação curta e nada aprovado.
  if (decision.action === Action.EXECUTE && context.hasPendingPlan && !context.approvalRequestOpen)
    return { kind: ConversationRouteKindEnum.BLOCKED, reply: buildApprovalConfirmationReply(context.pendingProjectCode) }
  if (context.isOwner && context.hasLegacyProjectPlan && isLegacyPlanFollowUp(decision, context))
    return { kind: ConversationRouteKindEnum.ATLAS_LEGACY_PLAN, approve: context.explicitApproval || decision.action === Action.EXECUTE }
  const command = buildControlCommand(decision, context)
  if (command) return { kind: ConversationRouteKindEnum.ATLAS_COMMAND, command }
  if (context.hasPendingProjectPlan && decision.action === Action.EXECUTE)
    return context.isOwner
      ? { kind: ConversationRouteKindEnum.ATLAS_APPROVAL, note: decision.note }
      : { kind: ConversationRouteKindEnum.BLOCKED, reply: NOT_AUTHORIZED_REPLY }
  if (decision.action === Action.PROJECT)
    return { kind: ConversationRouteKindEnum.ATLAS_PROJECT, projectIntent: decision.projectIntent ?? ProjectIntentEnum.PLAN, projectSlug: decision.projectSlug }
  if (context.isOwner && decision.action === Action.PROPOSE_PLAN && decision.development) return { kind: ConversationRouteKindEnum.ATLAS_PROPOSAL }
  return { kind: ConversationRouteKindEnum.APPLY }
}

// Aceite que cita outro código que não o do plano em discussão é ambíguo: nada é aprovado e o dono vê o porquê.
function findApprovalConflict(decision: ConversationDecisionType, context: ConversationRouteContextType): string | undefined {
  if (decision.action !== Action.EXECUTE || !decision.demandCode || !context.pendingProjectCode) return undefined
  if (decision.demandCode === context.pendingProjectCode) return undefined
  return `Você citou ${decision.demandCode}, mas o plano em discussão é ${context.pendingProjectCode}. Nada foi aprovado. Se é a ${decision.demandCode} que você quer aprovar, manda “aprovo ${decision.demandCode}”.`
}

export function buildAnswerCommand(demandCode: string, answerText: string): string {
  return 'responde ' + demandCode + ': ' + answerText
}

function buildControlCommand(decision: ConversationDecisionType, context: ConversationRouteContextType): string | undefined {
  if (!context.isOwner) return undefined
  if (decision.intent === Intent.ANSWER && decision.demandCode && decision.note) return buildAnswerCommand(decision.demandCode, context.text ?? decision.note)
  if (decision.intent === Intent.RESUME && decision.demandCode) return 'retoma ' + decision.demandCode
  if (decision.intent === Intent.DEPLOY && decision.demandCode) return 'sobe ' + decision.demandCode
  if (decision.intent === Intent.CANCEL && decision.demandCodes?.length) return 'cancela ' + decision.demandCodes.join(' ')
  if (decision.intent === Intent.CANCEL && decision.demandCode) return 'cancela ' + decision.demandCode
  if (decision.intent === Intent.CANCEL && context.hasPendingProjectPlan) return 'cancela'
  return undefined
}

function isLegacyPlanFollowUp(decision: ConversationDecisionType, context: ConversationRouteContextType): boolean {
  return context.explicitApproval || decision.intent === Intent.APPROVE || decision.intent === Intent.REFINE || decision.action === Action.EXECUTE
}
