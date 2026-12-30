import { parseRequestEnvelope } from '../../../shared/agent-kit/domain/request-envelope.js'
import { ConsultModeEnum } from './consult-mode.enum.js'
import { ConversationActionEnum as Action } from './conversation-action.enum.js'
import { ConversationIntentEnum as Intent } from './conversation-intent.enum.js'
import type {
  ConversationalInputType,
  ConversationDecisionType,
  ConversationIntentOutputType,
  ResolvedConversationDecisionType,
} from './conversational.types.js'
import { ProjectIntentEnum } from './project-intent.enum.js'

const NOTE_INTENTS: readonly Intent[] = [Intent.REFINE, Intent.APPROVE, Intent.ANSWER]
const DEMAND_CODE_FORMAT = /^[A-Z][A-Z0-9]{1,5}-\d{3,}$/

// Citar o agente pelo nome basta, mesmo que o modelo não marque o campo.
const LEARNING_PATH_MENTION = /\blearning[\s-]?path\b/i

export const UNKNOWN_PROJECT_REPLY = 'Não achei esse projeto entre os cadastrados. De qual deles você está falando?'
export const MISSING_TARGET_REPLY = 'De qual demanda você está falando? Me passa o código (tipo ORB-001) ou o nome do projeto.'
export const MISSING_ANSWER_TARGET_REPLY = 'Essa resposta é pra qual demanda parada? Me passa o código (tipo ORB-003) que eu sigo com ela.'
export const MACHINE_OWNER_ONLY_REPLY = 'Isso mexe na máquina do dono, então só ele pode pedir.'
export const NOTHING_TO_APPROVE_REPLY = 'Não tem nenhum plano esperando aprovação agora. Se for uma demanda específica, me passa o código.'

type ResolutionContextType = {
  intentOutput: ConversationIntentOutputType
  projectSlug?: string
  demandCode?: string
  hasPendingPlan: boolean
  pendingProjectPlan: boolean
}

// Os campos do modelo são sugestões: projeto e código só passam se o backend os conhece ou se têm o formato certo, e uma
// intenção sem alvo confiável vira pergunta sem efeito. A existência do código na demanda é conferida pelo Atlas.
export function resolveConversationDecision(intentOutput: ConversationIntentOutputType, input: ConversationalInputType): ResolvedConversationDecisionType {
  // A resposta a uma demanda parada é o texto dele; sem nota do modelo, vale a mensagem inteira.
  if (intentOutput.intent === Intent.ANSWER && !intentOutput.note?.trim())
    intentOutput = { ...intentOutput, note: parseRequestEnvelope(input.message).instruction }
  // A máquina é só do dono. O projeto citado é contexto do pedido, não o destino.
  if (intentOutput.intent === Intent.MACHINE && !input.ownerTurn) return clarify(intentOutput, MACHINE_OWNER_ONLY_REPLY)
  if (intentOutput.intent === Intent.MACHINE) intentOutput = { ...intentOutput, projectSlug: undefined }
  if (isStudyPlan(intentOutput, input))
    return {
      ...baseDecision({ intentOutput, hasPendingPlan: Boolean(input.pendingPlan), pendingProjectPlan: false }),
      action: Action.PROPOSE_PLAN,
      development: undefined,
      studyPlan: true,
    }
  const knownSlugs = (input.projects ?? []).map((projectLine) => projectLine.split(':')[0].trim())
  const suggestedSlug = intentOutput.projectSlug?.trim().toLowerCase() || undefined
  if (suggestedSlug && knownSlugs.length && !knownSlugs.includes(suggestedSlug)) return clarify(intentOutput, UNKNOWN_PROJECT_REPLY)
  const context: ResolutionContextType = {
    intentOutput,
    projectSlug: knownSlugs.length ? suggestedSlug : undefined,
    demandCode: normalizeDemandCode(intentOutput.demandCode),
    hasPendingPlan: Boolean(input.pendingPlan),
    pendingProjectPlan: Boolean(input.pendingProjectPlan),
  }
  return { ...baseDecision(context), ...routeIntent(context) }
}

// Plano de estudos vai sempre ao Learning Path Architect, nunca a um projeto: "cria as tarefas no tbfernandes" fala da conta, não do repositório.
function isStudyPlan(intentOutput: ConversationIntentOutputType, input: ConversationalInputType): boolean {
  if (input.pendingProjectPlan || normalizeDemandCode(intentOutput.demandCode)) return false
  const pendingStudyPlan = Boolean(input.pendingPlan && parseRequestEnvelope(input.pendingPlan).studyPlan)
  if (intentOutput.intent === Intent.REFINE) return pendingStudyPlan
  if (intentOutput.intent !== Intent.REQUEST) return false
  return Boolean(intentOutput.studyPlan) || LEARNING_PATH_MENTION.test(parseRequestEnvelope(input.message).instruction)
}

function routeIntent(context: ResolutionContextType): Partial<ConversationDecisionType> {
  const { intentOutput } = context
  switch (intentOutput.intent) {
    case Intent.STATUS:
      return context.projectSlug ? toProject(ProjectIntentEnum.QUERY) : { action: Action.REPLY }
    case Intent.REQUEST:
      return context.projectSlug ? toProject(ProjectIntentEnum.PLAN) : { action: Action.PROPOSE_PLAN }
    case Intent.REFINE:
      return routeRefine(context)
    case Intent.APPROVE:
      return context.hasPendingPlan ? { action: Action.EXECUTE } : routeTargeted(context, NOTHING_TO_APPROVE_REPLY)
    case Intent.CANCEL:
      if (normalizeDemandCodes(intentOutput.demandCodes)) return toProject(ProjectIntentEnum.PLAN)
      return context.hasPendingPlan && !context.demandCode ? { action: Action.DISCARD_PLAN } : routeTargeted(context, MISSING_TARGET_REPLY)
    case Intent.RESUME:
    case Intent.DEPLOY:
      return routeTargeted(context, MISSING_TARGET_REPLY)
    case Intent.ANSWER:
      return context.demandCode ? toProject(ProjectIntentEnum.PLAN) : { action: Action.REPLY, reply: MISSING_ANSWER_TARGET_REPLY }
    case Intent.CONSULT:
      return intentOutput.specialist || intentOutput.consultMode === ConsultModeEnum.DEBATE ? { action: Action.CONSULT } : { action: Action.REPLY }
    case Intent.RESTART:
      return { action: Action.RESTART }
    case Intent.MACHINE:
      return { action: Action.MACHINE }
    default:
      return { action: Action.REPLY }
  }
}

// Ajuste de demanda do Atlas vai para ele (mesma demanda); ajuste do plano que o próprio James montou é um plano revisado.
function routeRefine(context: ResolutionContextType): Partial<ConversationDecisionType> {
  if (context.projectSlug || context.demandCode || context.pendingProjectPlan) return toProject(ProjectIntentEnum.PLAN)
  if (context.hasPendingPlan) return { action: Action.PROPOSE_PLAN }
  return { action: Action.REPLY, reply: MISSING_TARGET_REPLY }
}

function routeTargeted(context: ResolutionContextType, missingTargetReply: string): Partial<ConversationDecisionType> {
  if (context.projectSlug || context.demandCode || context.pendingProjectPlan) return toProject(ProjectIntentEnum.PLAN)
  return { action: Action.REPLY, reply: missingTargetReply }
}

function toProject(projectIntent: ProjectIntentEnum): Partial<ConversationDecisionType> {
  return { action: Action.PROJECT, projectIntent }
}

function baseDecision({ intentOutput, projectSlug, demandCode }: ResolutionContextType): ResolvedConversationDecisionType {
  return {
    ...intentOutput,
    action: Action.REPLY,
    projectSlug,
    demandCode,
    // Nota só existe em ajuste ou aprovação; numa pergunta o plano fica intacto.
    note: NOTE_INTENTS.includes(intentOutput.intent) ? intentOutput.note?.trim() || undefined : undefined,
    demandCodes: intentOutput.intent === Intent.CANCEL ? normalizeDemandCodes(intentOutput.demandCodes) : undefined,
    // Só a preferência declarada como duradoura segue para o registro; o resto vale apenas para esta resposta.
    preference: intentOutput.intent === Intent.PREFERENCE && intentOutput.preference?.durable ? intentOutput.preference : undefined,
    memoryRequest: intentOutput.intent === Intent.MEMORY ? intentOutput.memoryRequest : undefined,
    // Debate só a partir de uma consulta; em qualquer outra intenção o campo é ignorado.
    consultMode: intentOutput.intent === Intent.CONSULT ? intentOutput.consultMode : undefined,
  }
}

function clarify(intentOutput: ConversationIntentOutputType, reply: string): ResolvedConversationDecisionType {
  return { intent: intentOutput.intent, action: Action.REPLY, reply }
}

function normalizeDemandCodes(demandCodes: string[] | undefined): string[] | undefined {
  const normalized = [...new Set((demandCodes ?? []).map(normalizeDemandCode).filter((demandCode) => demandCode !== undefined))]
  return normalized.length ? normalized : undefined
}

function normalizeDemandCode(demandCode: string | undefined): string | undefined {
  const normalized = demandCode?.trim().toUpperCase()
  return normalized && DEMAND_CODE_FORMAT.test(normalized) ? normalized : undefined
}
