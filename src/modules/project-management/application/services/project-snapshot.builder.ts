import type { ProjectSnapshotType, ProjectTaskSnapshotType } from '../../../agents/index.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'

export function toProjectSnapshot(projectEntity: ProjectEntity): ProjectSnapshotType {
  return {
    slug: projectEntity.slug,
    name: projectEntity.name,
    taskPrefix: projectEntity.taskPrefix,
    category: projectEntity.category,
    status: projectEntity.status,
    priority: projectEntity.priority,
    description: projectEntity.description,
    objectives: projectEntity.objectives,
  }
}

export function toTaskSnapshots(projectTaskEntities: ProjectTaskEntity[]): ProjectTaskSnapshotType[] {
  const codeById = new Map(projectTaskEntities.map((projectTaskEntity) => [projectTaskEntity.id, projectTaskEntity.code]))
  return projectTaskEntities.map((projectTaskEntity) => ({
    code: projectTaskEntity.code,
    title: projectTaskEntity.title,
    status: projectTaskEntity.status,
    priority: projectTaskEntity.priority,
    type: projectTaskEntity.type,
    assignedAgent: projectTaskEntity.assignedAgent,
    dependsOn: projectTaskEntity.dependsOnTaskIds.map((dependsOnTaskId) => codeById.get(dependsOnTaskId) ?? dependsOnTaskId),
    updatedAt: projectTaskEntity.updatedAt.toISOString().slice(0, 10),
  }))
}

// Identifica o projeto pelo texto sem chamar modelo: nome, slug ou prefixo como palavra inteira.
export function findMentionedProjects(text: string, projectEntities: ProjectEntity[]): ProjectEntity[] {
  const normalizedText = normalizeForMatch(text)
  return projectEntities.filter((projectEntity) =>
    [
      projectEntity.name,
      projectEntity.slug,
      projectEntity.taskPrefix,
      projectEntity.id,
      projectEntity.integrations.tbfernandes?.projectId ?? '',
      projectEntity.toProps().repositoryUrl ?? '',
      projectEntity.workspacePath ?? '',
      ...projectEntity.aliases,
      ...projectEntity.repositories,
    ].some((projectAlias) => containsWord(normalizedText, normalizeForMatch(projectAlias))),
  )
}

export function normalizeForMatch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function containsWord(normalizedText: string, normalizedWord: string): boolean {
  if (!normalizedWord) return false
  const escapedWord = normalizedWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[^a-z0-9])${escapedWord}(?:$|[^a-z0-9])`).test(normalizedText)
}
