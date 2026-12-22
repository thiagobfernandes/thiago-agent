import { AgentMessageTypeEnum } from '../../../agent-communication/index.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectExecutionStageEnum } from '../../domain/enums/project-execution-stage.enum.js'
import { RecordProjectExecutionStepDTO } from '../dtos/record-project-execution-step.dto.js'

export type StageMessageType = {
  senderAgentId: string
  recipientAgentId?: string
  type: AgentMessageTypeEnum
  content: string
  internalContent?: string
  requiresResponse?: boolean
  // Só o histórico interno (agent_messages): não vai ao Slack.
  internalOnly?: boolean
}

export type StageMessageOptionsType = { sensitive: boolean }

const AGENT_NAMES: Record<string, string> = { supervisor: 'Supervisor', developer: 'Developer', reviewer: 'Reviewer', documentation: 'Documentation' }
const PRIORITY_NAMES: Record<string, string> = { critical: 'crítica', high: 'alta', medium: 'média', low: 'baixa' }

// Texto fixo por etapa: o andamento vira conversa no Slack sem gastar nenhuma inferência.
export function buildApprovalMessages(rootTaskEntity: ProjectTaskEntity, taskCount: number): StageMessageType[] {
  const assignedAgent = rootTaskEntity.assignedAgent ?? 'supervisor'
  const extraTasks = taskCount > 1 ? `\n${taskCount - 1} subtarefa(s) vinculada(s).` : ''
  return [
    {
      senderAgentId: 'project_manager',
      recipientAgentId: assignedAgent,
      type: AgentMessageTypeEnum.TASK_ASSIGNED,
      content: `Nova demanda criada.\n${rootTaskEntity.code} — ${rootTaskEntity.title}\nPrioridade ${PRIORITY_NAMES[rootTaskEntity.priority]}.\nResponsável inicial — ${AGENT_NAMES[assignedAgent] ?? assignedAgent}.${extraTasks}`,
    },
  ]
}

export function buildStageMessages(
  recordProjectExecutionStepDTO: RecordProjectExecutionStepDTO,
  stageMessageOptions: StageMessageOptionsType = { sensitive: false },
): StageMessageType[] {
  if (recordProjectExecutionStepDTO.handoff) return buildHandoffMessages(recordProjectExecutionStepDTO, stageMessageOptions)
  const stageMessageBuilder = STAGE_MESSAGE_BUILDERS[recordProjectExecutionStepDTO.stage]
  const messages = stageMessageBuilder(recordProjectExecutionStepDTO)
  if (messages.length) messages[0].internalContent = recordProjectExecutionStepDTO.resultSummary
  return messages
}

// Pergunta técnica e resposta resolvidas entre os agentes ficam no histórico interno. Só uma decisão tomada sai para o canal,
// com o texto real dela, e nunca em projeto profissional ou confidencial. Decisão do dono sai pelo bloqueio, não por aqui.
function buildHandoffMessages(recordProjectExecutionStepDTO: RecordProjectExecutionStepDTO, stageMessageOptions: StageMessageOptionsType): StageMessageType[] {
  const handoff = recordProjectExecutionStepDTO.handoff!
  const trail = buildHandoffTrail(handoff)
  if (recordProjectExecutionStepDTO.stage === ProjectExecutionStageEnum.QUESTION)
    return [
      {
        senderAgentId: 'developer',
        recipientAgentId: 'supervisor',
        type: AgentMessageTypeEnum.QUESTION,
        content: handoff.question,
        internalContent: trail,
        internalOnly: true,
      },
    ]
  const isDecision = handoff.outcome === 'decision'
  return [
    {
      senderAgentId: 'supervisor',
      recipientAgentId: 'developer',
      type: isDecision ? AgentMessageTypeEnum.TECHNICAL_DECISION : AgentMessageTypeEnum.ANSWER,
      content: isDecision ? `Decisão técnica: ${handoff.answer ?? ''}` : (handoff.answer ?? ''),
      internalContent: trail,
      internalOnly: !isDecision || stageMessageOptions.sensitive,
    },
  ]
}

function buildHandoffTrail(handoff: NonNullable<RecordProjectExecutionStepDTO['handoff']>): string {
  return [
    `Transferência ${handoff.id}`,
    `Pergunta: ${handoff.question}`,
    handoff.reason ? `Motivo: ${handoff.reason}` : '',
    handoff.outcome ? `Resultado: ${handoff.outcome}` : '',
    handoff.answer ? `Resposta: ${handoff.answer}` : '',
    handoff.evidence.length ? `Evidências: ${handoff.evidence.join(', ')}` : '',
    handoff.effect ? `Efeito: ${handoff.effect}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

// O cartão recebe o que ajuda quem acompanha: pergunta interna e resposta sem decisão não viram comentário, nem decisão de
// projeto profissional ou confidencial.
export function isCardWorthy(recordProjectExecutionStepDTO: RecordProjectExecutionStepDTO, sensitive: boolean): boolean {
  const handoff = recordProjectExecutionStepDTO.handoff
  if (!handoff) return true
  return recordProjectExecutionStepDTO.stage === ProjectExecutionStageEnum.ANSWER && handoff.outcome === 'decision' && !sensitive
}

const STAGE_MESSAGE_BUILDERS: Record<ProjectExecutionStageEnum, (recordProjectExecutionStepDTO: RecordProjectExecutionStepDTO) => StageMessageType[]> = {
  [ProjectExecutionStageEnum.STARTED]: () => [
    {
      senderAgentId: 'supervisor',
      recipientAgentId: 'project_manager',
      type: AgentMessageTypeEnum.TASK_STARTED,
      content: 'Cartão confirmado. Execução registrada no NOUS.',
    },
  ],
  // Registro sem o evento da transferência (antigo): o texto fica só no histórico interno. O anúncio genérico no canal
  // ("Preciso de uma decisão", "Decisão enviada nos passos") não dizia qual pergunta nem qual decisão.
  [ProjectExecutionStageEnum.QUESTION]: () => [
    {
      senderAgentId: 'developer',
      recipientAgentId: 'supervisor',
      type: AgentMessageTypeEnum.QUESTION,
      content: 'Pergunta técnica registrada.',
      internalOnly: true,
    },
  ],
  [ProjectExecutionStageEnum.ANSWER]: () => [
    {
      senderAgentId: 'supervisor',
      recipientAgentId: 'developer',
      type: AgentMessageTypeEnum.ANSWER,
      content: 'Resposta técnica registrada.',
      internalOnly: true,
    },
  ],
  [ProjectExecutionStageEnum.PLANNED]: () => [
    {
      senderAgentId: 'supervisor',
      recipientAgentId: 'developer',
      type: AgentMessageTypeEnum.TASK_ASSIGNED,
      content: 'Planejamento técnico concluído. Developer, pode implementar seguindo o plano.',
    },
  ],
  [ProjectExecutionStageEnum.BLOCKED]: (dto) => [
    {
      senderAgentId: 'supervisor',
      recipientAgentId: 'project_manager',
      type: AgentMessageTypeEnum.BLOCKER,
      content: `Faltam ${dto.blockingQuestionsCount ?? 1} informação(ões) que não dá para assumir. As perguntas foram enviadas ao dono.`,
      requiresResponse: true,
    },
    {
      senderAgentId: 'project_manager',
      recipientAgentId: 'conversational',
      type: AgentMessageTypeEnum.ESCALATION,
      content: 'Tarefa bloqueada aguardando resposta do dono.',
      requiresResponse: true,
    },
  ],
  [ProjectExecutionStageEnum.DEVELOPED]: (dto) =>
    dto.goesToReview
      ? [
          {
            senderAgentId: 'developer',
            recipientAgentId: 'reviewer',
            type: AgentMessageTypeEnum.REVIEW_REQUEST,
            content: `${(dto.reviewRound ?? 0) > 0 ? 'Correções realizadas. Solicito nova revisão.' : 'Implementação concluída.'} ${describeChangedFiles(dto)}Solicito revisão do @Reviewer.`,
          },
        ]
      : [
          {
            senderAgentId: 'developer',
            recipientAgentId: 'project_manager',
            type: AgentMessageTypeEnum.PROGRESS_UPDATE,
            content: 'Execução concluída, sem alteração de código para revisar.',
          },
        ],
  [ProjectExecutionStageEnum.CHANGES_REQUESTED]: (dto) => [
    {
      senderAgentId: 'reviewer',
      recipientAgentId: 'developer',
      type: AgentMessageTypeEnum.CHANGES_REQUESTED,
      content: `Foram encontrados ${dto.reviewIssuesCount ?? 0} problema(s). Encaminhei os critérios de correção ao Developer.`,
    },
  ],
  [ProjectExecutionStageEnum.REVIEW_APPROVED]: () => [
    { senderAgentId: 'reviewer', recipientAgentId: 'developer', type: AgentMessageTypeEnum.REVIEW_APPROVED, content: 'Revisão aprovada.' },
    {
      senderAgentId: 'project_manager',
      recipientAgentId: 'documentation',
      type: AgentMessageTypeEnum.DOCUMENTATION_REQUEST,
      content: 'Documentation, pode atualizar a documentação.',
    },
  ],
  [ProjectExecutionStageEnum.DOCUMENTED]: () => [
    { senderAgentId: 'documentation', recipientAgentId: 'finalizer', type: AgentMessageTypeEnum.PROGRESS_UPDATE, content: 'Documentação atualizada.' },
  ],
  [ProjectExecutionStageEnum.COMPLETED]: () => [
    {
      senderAgentId: 'project_manager',
      recipientAgentId: 'conversational',
      type: AgentMessageTypeEnum.TASK_COMPLETED,
      content: '✅ Tarefa concluída. Entrega registrada no NOUS.',
    },
  ],
  [ProjectExecutionStageEnum.FAILED]: (dto) =>
    dto.reviewRoundsExhausted
      ? [
          {
            senderAgentId: 'reviewer',
            recipientAgentId: 'project_manager',
            type: AgentMessageTypeEnum.ESCALATION,
            content: `Limite de revisões atingido com ${dto.reviewIssuesCount ?? 0} pendência(s). Tarefa bloqueada.`,
          },
          {
            senderAgentId: 'project_manager',
            recipientAgentId: 'conversational',
            type: AgentMessageTypeEnum.ESCALATION,
            requiresResponse: true,
            content: 'A revisão não foi aprovada. James, peça uma decisão ao proprietário.',
          },
        ]
      : [
          {
            senderAgentId: 'project_manager',
            recipientAgentId: 'conversational',
            type: AgentMessageTypeEnum.TASK_FAILED,
            content: 'A execução falhou e a demanda foi bloqueada.',
          },
        ],
}

function describeChangedFiles(recordProjectExecutionStepDTO: RecordProjectExecutionStepDTO): string {
  const changedFilesCount = recordProjectExecutionStepDTO.changedFilesCount
  return changedFilesCount ? `${changedFilesCount} arquivo(s) alterado(s). ` : ''
}
