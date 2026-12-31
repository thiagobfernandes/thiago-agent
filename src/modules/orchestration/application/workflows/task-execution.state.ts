import { Annotation } from '@langchain/langgraph'
import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import type {
  DeveloperReportType,
  DocumentationReportType,
  ExecutionPlanType,
  LearningRoadmapReportType,
  ReviewVerdictType,
  SupervisorReadingType,
} from '../../../agents/index.js'
import type { AdvisorResolutionType } from '../../../argos/index.js'
import { mergeHandoffs, type TechnicalHandoffType } from './technical-handoff.js'

export const TaskExecutionState = Annotation.Root({
  taskId: Annotation<string>(),
  trelloCardId: Annotation<string | undefined>(),
  needsProjectPlan: Annotation<boolean>(),
  request: Annotation<string>(),
  workspacePath: Annotation<string>(),
  account: Annotation<AgentAccountEnum>(),
  executionPlan: Annotation<ExecutionPlanType | undefined>(),
  // Hash dos arquivos que o Supervisor leu, gravado junto com o plano (inclusive no diário da retomada).
  readingSnapshot: Annotation<Record<string, string> | undefined>(),
  // Leituras conferidas logo antes de cada rodada do Developer; não é devolvido ao estado.
  supervisorReadings: Annotation<SupervisorReadingType[] | undefined>(),
  developerReport: Annotation<DeveloperReportType | undefined>(),
  reviewVerdict: Annotation<ReviewVerdictType | undefined>(),
  // Versão do plano dentro da execução: sobe a cada saída do Supervisor. Transferência de outra versão é recusada.
  planVersion: Annotation<number>({ reducer: (_current, next) => next, default: () => 0 }),
  // Trilha das transferências técnicas (pedido, resposta e efeito), gravada no diário junto com cada etapa.
  technicalHandoffs: Annotation<TechnicalHandoffType[]>({ reducer: mergeHandoffs, default: () => [] }),
  pendingHandoffId: Annotation<string | undefined>(),
  // Respostas do Argos a dúvidas técnicas desta execução. Valem para todos os agentes seguintes.
  advisorAnswers: Annotation<AdvisorResolutionType[]>({ reducer: (current, next) => [...current, ...next], default: () => [] }),
  advisorRounds: Annotation<number>({ reducer: (_current, next) => next, default: () => 0 }),
  readablePaths: Annotation<string[] | undefined>(),
  // O que o sistema fez para resolver falta de acesso (arquivos copiados, comandos do Hermes). Vale para as etapas seguintes.
  accessGrants: Annotation<string[]>({ reducer: (current, next) => [...current, ...next], default: () => [] }),
  accessRounds: Annotation<number>({ reducer: (_current, next) => next, default: () => 0 }),
  questionRounds: Annotation<number>({ reducer: (_current, next) => next, default: () => 0 }),
  reviewRounds: Annotation<number>({ reducer: (_current, next) => next, default: () => 0 }),
  // Retomada de uma revisão esgotada ganha novas rodadas a partir das que já aconteceram.
  reviewRoundLimit: Annotation<number | undefined>(),
  documentationReport: Annotation<DocumentationReportType | undefined>(),
  learningRoadmapReport: Annotation<LearningRoadmapReportType | undefined>(),
  finalMessage: Annotation<string>(),
  totalCostUsd: Annotation<number>({ reducer: (current, increment) => current + increment, default: () => 0 }),
})

export type TaskExecutionStateType = typeof TaskExecutionState.State
