import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { Options } from '@anthropic-ai/claude-agent-sdk'
import { AgentRoleEnum } from '../domain/agent-role.enum.js'

const SKILLS_DIRECTORY = path.join('.claude', 'skills')
const SKILL_FILE_NAME = 'SKILL.md'
// Quem trabalha dentro da tarefa do projeto. James, Atlas, Finalizer e auxiliares ficam com o contexto do NOUS.
const PROJECT_SETTINGS_ROLES: ReadonlySet<string> = new Set([
  AgentRoleEnum.SUPERVISOR,
  AgentRoleEnum.DEVELOPER,
  AgentRoleEnum.REVIEWER,
  AgentRoleEnum.DOCUMENTATION,
])
const ANCESTOR_MEMORY_FILES = ['CLAUDE.md', 'CLAUDE.local.md', path.join('.claude', 'CLAUDE.md')]

export type ProjectSettingsOptionsType = Required<Pick<Options, 'settingSources' | 'settings'>> & { skillNames: string[] }

export function parseProjectList(value: string): string[] {
  return value
    .split(',')
    .map((slug) => slug.trim())
    .filter(Boolean)
}

export function usesProjectSettings(role: string, projectSlug: string | undefined, nativeProjects: readonly string[]): boolean {
  return Boolean(projectSlug && nativeProjects.includes(projectSlug) && PROJECT_SETTINGS_ROLES.has(role))
}

// Carrega o .claude/ do projeto alvo (CLAUDE.md, rules, skills, hooks), como se o dono abrisse o Claude Code nele.
// Só o projeto: o CLAUDE.md das pastas acima (a home do dono, por exemplo) não entra.
export function buildProjectSettingsOptions(workingDirectory: string): ProjectSettingsOptionsType {
  return {
    settingSources: ['project'],
    settings: { claudeMdExcludes: buildAncestorMemoryExcludes(workingDirectory) },
    skillNames: findProjectSkillNames(workingDirectory),
  }
}

export function findProjectSkillNames(workingDirectory: string): string[] {
  const skillsDirectory = path.join(workingDirectory, SKILLS_DIRECTORY)
  if (!existsSync(skillsDirectory)) return []
  return readdirSync(skillsDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(skillsDirectory, entry.name, SKILL_FILE_NAME)))
    .map((entry) => entry.name)
    .toSorted()
}

function buildAncestorMemoryExcludes(workingDirectory: string): string[] {
  const excludes: string[] = []
  let directory = path.dirname(path.resolve(workingDirectory))
  while (directory !== path.dirname(directory)) {
    excludes.push(...ANCESTOR_MEMORY_FILES.map((fileName) => path.join(directory, fileName)))
    directory = path.dirname(directory)
  }
  return excludes
}
