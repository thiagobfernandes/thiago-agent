import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import type { AgentDefinitionType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { buildExecutionPlanSection, buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import { ExecutionTrackEnum } from '../supervisor/execution-track.enum.js'
import { DeveloperDefinition, ResearchDefinition, TextDeliveryDefinition, ValidationDefinition, VisualAssetDefinition } from './developer.definition.js'
import { DeveloperInputType, DeveloperReportType, SupervisorReadingType } from './developer.types.js'

function buildHandoffSections(developerInput: DeveloperInputType): string[] {
  const sections: string[] = []
  const supervisorAnswer = developerInput.supervisorAnswer
  if (supervisorAnswer)
    sections.push(
      buildPromptSection(
        'Resposta do Supervisor à sua dúvida',
        [
          `Dúvida: ${supervisorAnswer.question}`,
          `Resultado: ${supervisorAnswer.outcome}`,
          supervisorAnswer.answer,
          buildPromptList(supervisorAnswer.evidence),
        ].join('\n'),
      ),
    )
  const reviewerQuestion = developerInput.reviewerQuestion
  if (reviewerQuestion)
    sections.push(
      buildPromptSection(
        'Pergunta do Reviewer',
        [`Motivo: ${reviewerQuestion.reason}`, reviewerQuestion.question, buildPromptList(reviewerQuestion.evidence)].join('\n'),
      ),
    )
  return sections
}

function buildReadingText(supervisorReading: SupervisorReadingType): string {
  const location = supervisorReading.lines ? `${supervisorReading.path}:${supervisorReading.lines}` : supervisorReading.path
  return `${location} (${READING_STATUS_LABELS[String(supervisorReading.changedSincePlan)]}): ${supervisorReading.finding}`
}

// Variante do Developer por trilha (ferramentas, prompt e modelo). Trilha fora da tabela usa o DeveloperDefinition.
// O caminho da trilha no grafo fica na declaração dela (orchestration/application/routing/routes).
const DEVELOPER_DEFINITION_BY_TRACK: Partial<Record<ExecutionTrackEnum, AgentDefinitionType<DeveloperReportType>>> = {
  [ExecutionTrackEnum.RESEARCH]: ResearchDefinition,
  [ExecutionTrackEnum.TEXT_DELIVERY]: TextDeliveryDefinition,
  [ExecutionTrackEnum.VALIDATION]: ValidationDefinition,
  [ExecutionTrackEnum.VISUAL_ASSET]: VisualAssetDefinition,
}

const READING_STATUS_LABELS: Record<string, string> = {
  false: 'sem mudança desde o plano',
  true: 'MUDOU desde o plano, releia',
  undefined: 'mudança não conferida',
}

@Injectable()
export class DeveloperAgent extends BaseAgent<DeveloperInputType, DeveloperReportType> {
  protected readonly definition = DeveloperDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected override definitionFor(input: DeveloperInputType) {
    return DEVELOPER_DEFINITION_BY_TRACK[input.executionPlan.track] ?? this.definition
  }

  protected buildPrompt(developerInput: DeveloperInputType): string {
    return buildPrompt([
      buildPromptSection('Solicitação', developerInput.request),
      buildExecutionPlanSection(developerInput.executionPlan),
      ...buildHandoffSections(developerInput),
      buildPromptSection('Leituras do Supervisor', buildPromptList((developerInput.supervisorReadings ?? []).map(buildReadingText))),
      buildPromptSection(
        'Pendências da revisão anterior',
        buildPromptList(developerInput.reviewIssues.map((reviewIssue) => `${reviewIssue.file}: ${reviewIssue.detail}`)),
      ),
    ])
  }
}
