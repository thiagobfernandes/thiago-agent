import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { AgentDefinitionType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import { ProjectManagerAnswerDefinition, ProjectManagerPlanningDefinition } from './project-manager.definition.js'
import { ProjectManagerModeEnum } from './project-manager.enums.js'
import { ProjectManagerInputType, ProjectManagerOutputType, ProjectSnapshotType, ProjectTaskSnapshotType } from './project-manager.types.js'

@Injectable()
export class ProjectManagerAgent extends BaseAgent<ProjectManagerInputType, ProjectManagerOutputType> {
  protected readonly definition = ProjectManagerPlanningDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  // Planejar pede o modelo principal; consultar status cabe num modelo econômico.
  protected definitionFor(projectManagerInput: ProjectManagerInputType): AgentDefinitionType<ProjectManagerOutputType> {
    const definition = projectManagerInput.mode === ProjectManagerModeEnum.PLAN ? ProjectManagerPlanningDefinition : ProjectManagerAnswerDefinition
    return projectManagerInput.tools?.length ? { ...definition, customTools: projectManagerInput.tools, maxTurns: 5 } : definition
  }

  protected buildPrompt(projectManagerInput: ProjectManagerInputType): string {
    return buildPrompt([
      buildPromptSection('Modo', projectManagerInput.mode === ProjectManagerModeEnum.PLAN ? 'planejamento' : 'consulta'),
      buildPromptSection(projectManagerInput.mode === ProjectManagerModeEnum.PLAN ? 'Demanda' : 'Pergunta', projectManagerInput.request),
      buildPromptSection('Projetos', buildPromptList(projectManagerInput.projects.map((projectSnapshot) => formatProject(projectSnapshot)))),
      buildPromptSection('Tarefas', buildPromptList(projectManagerInput.tasks.map((projectTaskSnapshot) => formatTask(projectTaskSnapshot)))),
      buildPromptSection('Atividades recentes', buildPromptList(projectManagerInput.recentActivities)),
    ])
  }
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
