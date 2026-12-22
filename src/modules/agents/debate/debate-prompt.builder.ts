import { buildPrompt, buildPromptSection } from '../prompt-section.builder.js'
import type { DebateBriefType } from './debate.types.js'

export function buildDebateBriefSections(debateBrief: DebateBriefType): string {
  return buildPrompt([
    ...(debateBrief.projectName ? [buildPromptSection('Projeto', debateBrief.projectName)] : []),
    buildPromptSection('Problema, restrições e evidências que o dono informou', debateBrief.problem),
  ])
}
