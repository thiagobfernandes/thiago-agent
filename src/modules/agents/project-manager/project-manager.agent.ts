import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { allowReadingFolder } from '../../../shared/agent-kit/domain/agent-tool.js'
import { AgentDefinitionType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { AgentExecutionResultType, AgentRunContextType } from '../../../shared/agent-kit/domain/agent-execution.type.js'
import { buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import {
  PLANNING_MAX_TURNS,
  ProjectManagerAnswerDefinition,
  ProjectManagerPlanningDefinition,
  ProjectManagerRoadmapDefinition,
} from './project-manager.definition.js'
import { ProjectManagerModeEnum } from './project-manager.enums.js'
import { ProjectManagerInputType, ProjectManagerOutputType, ProjectSnapshotType, ProjectTaskSnapshotType } from './project-manager.types.js'

@Injectable()
export class ProjectManagerAgent extends BaseAgent<ProjectManagerInputType, ProjectManagerOutputType> {
  protected readonly definition = ProjectManagerPlanningDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  async execute(projectManagerInput: ProjectManagerInputType, context: AgentRunContextType = {}): Promise<AgentExecutionResultType<ProjectManagerOutputType>> {
    return super.execute(projectManagerInput, { ...context, workspacePath: projectManagerInput.workspacePath ?? context.workspacePath })
  }

  // Planejar pede o modelo principal; consultar status cabe num modelo econômico.
  protected definitionFor(projectManagerInput: ProjectManagerInputType): AgentDefinitionType<ProjectManagerOutputType> {
    const definition = DEFINITIONS[projectManagerInput.mode]
    // Sem diretório do projeto, o cwd seria o do NOUS: nada de leitura, para o plano não se basear no repositório errado.
    const readable = projectManagerInput.workspacePath
      ? { ...definition, allowedTools: [...definition.allowedTools, ...findExtraFolders(projectManagerInput).flatMap(allowReadingFolder)] }
      : { ...definition, allowedTools: [] }
    return projectManagerInput.tools?.length
      ? { ...readable, customTools: projectManagerInput.tools, maxTurns: Math.max(readable.maxTurns, TOOL_TURNS[projectManagerInput.mode]) }
      : readable
  }

  protected buildPrompt(projectManagerInput: ProjectManagerInputType): string {
    return buildPrompt([
      buildPromptSection('Modo', MODE_NAMES[projectManagerInput.mode]),
      buildPromptSection(REQUEST_SECTIONS[projectManagerInput.mode], projectManagerInput.request),
      buildPromptSection('Outras pastas que você pode ler (caminho absoluto)', findExtraFolders(projectManagerInput).join('\n')),
      buildPromptSection('Projetos', buildPromptList(projectManagerInput.projects.map((projectSnapshot) => formatProject(projectSnapshot)))),
      buildPromptSection('Tarefas', buildPromptList(projectManagerInput.tasks.map((projectTaskSnapshot) => formatTask(projectTaskSnapshot)))),
      buildPromptSection('Atividades recentes', buildPromptList(projectManagerInput.recentActivities)),
    ])
  }
}

const DEFINITIONS = {
  [ProjectManagerModeEnum.PLAN]: ProjectManagerPlanningDefinition,
  [ProjectManagerModeEnum.ANSWER]: ProjectManagerAnswerDefinition,
  [ProjectManagerModeEnum.ROADMAP]: ProjectManagerRoadmapDefinition,
} as const
// O roadmap consulta mais o quadro e os repositórios antes de montar várias fases.
const TOOL_TURNS = {
  [ProjectManagerModeEnum.PLAN]: PLANNING_MAX_TURNS,
  [ProjectManagerModeEnum.ANSWER]: 5,
  [ProjectManagerModeEnum.ROADMAP]: PLANNING_MAX_TURNS,
} as const
const MODE_NAMES = {
  [ProjectManagerModeEnum.PLAN]: 'planejamento',
  [ProjectManagerModeEnum.ANSWER]: 'consulta',
  [ProjectManagerModeEnum.ROADMAP]: 'roadmap',
} as const
const REQUEST_SECTIONS = {
  [ProjectManagerModeEnum.PLAN]: 'Demanda',
  [ProjectManagerModeEnum.ANSWER]: 'Pergunta',
  [ProjectManagerModeEnum.ROADMAP]: 'Tema do roadmap',
} as const

// Consulta de status não lê arquivos; sem diretório de projeto, também não.
function findExtraFolders({ mode, workspacePath, readablePaths }: ProjectManagerInputType): string[] {
  return workspacePath && mode !== ProjectManagerModeEnum.ANSWER ? (readablePaths ?? []) : []
}

function formatProject(projectSnapshot: ProjectSnapshotType): string {
  const objectives = projectSnapshot.objectives.length > 0 ? `; objetivos: ${projectSnapshot.objectives.join(' | ')}` : ''
  const description = projectSnapshot.description ? `; ${projectSnapshot.description}` : ''
  return `${projectSnapshot.name} (slug ${projectSnapshot.slug}, prefixo ${projectSnapshot.taskPrefix}, ${projectSnapshot.category}, ${projectSnapshot.status}, prioridade ${projectSnapshot.priority})${description}${objectives}`
}

function formatTask(projectTaskSnapshot: ProjectTaskSnapshotType): string {
  const dependsOn = projectTaskSnapshot.dependsOn.length > 0 ? `; depende de ${projectTaskSnapshot.dependsOn.join(', ')}` : ''
  const assignedAgent = projectTaskSnapshot.assignedAgent ? `; com ${projectTaskSnapshot.assignedAgent}` : ''
  return `${projectTaskSnapshot.code} — ${projectTaskSnapshot.title} [${projectTaskSnapshot.status}, ${projectTaskSnapshot.priority}, ${projectTaskSnapshot.type}]${assignedAgent}${dependsOn}; atualizada em ${projectTaskSnapshot.updatedAt}`
}
