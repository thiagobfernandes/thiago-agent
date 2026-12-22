import { access } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { AgentDefinitionType } from '../../shared/agent-kit/domain/agent-definition.type.js'
import { AgentMcpServerEnum } from '../../shared/agent-kit/domain/agent-mcp-server.js'
import { ConversationSummarizerDefinition } from './conversation-summarizer/conversation-summarizer.definition.js'
import { ConversationalDefinition } from './conversational/conversational.definition.js'
import { DeveloperDefinition } from './developer/developer.definition.js'
import { DocumentationDefinition } from './documentation/documentation.definition.js'
import { FinalizerDefinition } from './finalizer/finalizer.definition.js'
import { LearningPathArchitectDefinition } from './learning-path-architect/learning-path-architect.definition.js'
import { MastersAdvisorDefinition } from './masters-advisor/masters-advisor.definition.js'
import {
  ProjectManagerAnswerDefinition,
  ProjectManagerPlanningDefinition,
  ProjectManagerRoadmapDefinition,
} from './project-manager/project-manager.definition.js'
import { ReviewerDefinition } from './reviewer/reviewer.definition.js'
import { StudyGuideDefinition } from './study-guide/study-guide.definition.js'
import { SupervisorDefinition } from './supervisor/supervisor.definition.js'

import { buildDebateOpinionDefinition } from './debate/debate-opinion.definition.js'
import { DebatePerspectiveEnum } from './debate/debate-perspective.enum.js'
import { DebateSynthesisDefinition } from './debate/debate-synthesis.definition.js'
type CapabilitiesType = Pick<AgentDefinitionType, 'name' | 'skills' | 'mcpServers' | 'allowedTools'>

const definitions: CapabilitiesType[] = [
  ConversationalDefinition,
  ConversationSummarizerDefinition,
  SupervisorDefinition,
  DeveloperDefinition,
  ReviewerDefinition,
  DocumentationDefinition,
  FinalizerDefinition,
  LearningPathArchitectDefinition,
  StudyGuideDefinition,
  MastersAdvisorDefinition,
  ProjectManagerPlanningDefinition,
  ProjectManagerAnswerDefinition,
  ProjectManagerRoadmapDefinition,
  buildDebateOpinionDefinition(DebatePerspectiveEnum.ARCHITECTURE),
  buildDebateOpinionDefinition(DebatePerspectiveEnum.IMPLEMENTATION),
  buildDebateOpinionDefinition(DebatePerspectiveEnum.RISK),
  DebateSynthesisDefinition,
]

const READ_ONLY_TOOL_PATTERN = /^(?:get|list|search|query|resolve|explain|analyze|citation|execute_sql)/

function findTools(definition: CapabilitiesType, server: AgentMcpServerEnum): readonly string[] | undefined {
  const mcpServerAccess = definition.mcpServers?.find((candidate) => candidate.server === server)
  return mcpServerAccess && (mcpServerAccess.tools ?? ['*'])
}

describe('agent capabilities', () => {
  it.each(definitions)('should find every skill $name declares', async ({ skills }) => {
    for (const skillName of skills ?? []) {
      await expect(access(path.resolve('capabilities/skills', skillName, 'SKILL.md'))).resolves.toBeUndefined()
    }
  })

  it('should keep the skill library identical to the reviewed version', async () => {
    const { checkSkillLibrary } = await import(pathToFileURL(path.resolve('scripts/check-skills.mjs')).href)
    expect(await checkSkillLibrary()).toBeGreaterThan(0)
  })

  it.each([AgentMcpServerEnum.FORGEJO, AgentMcpServerEnum.POSTGRES])('should expose only read tools of %s', (server) => {
    const toolNames = definitions.flatMap((definition) => findTools(definition, server) ?? [])

    expect(toolNames.length).toBeGreaterThan(0)
    expect(toolNames.filter((toolName) => !READ_ONLY_TOOL_PATTERN.test(toolName))).toEqual([])
  })

  it('should give code and database access only to the agents that work on code', () => {
    const agentNames = definitions
      .filter((definition) => findTools(definition, AgentMcpServerEnum.FORGEJO) ?? findTools(definition, AgentMcpServerEnum.POSTGRES))
      .map(({ name }) => name)

    expect(agentNames).toEqual(['developer', 'reviewer'])
  })

  it('should let nobody delete anything on the study account', () => {
    const toolNames = definitions.flatMap((definition) => findTools(definition, AgentMcpServerEnum.TBFERNANDES) ?? [])

    expect(toolNames).not.toContain('*')
    expect(toolNames.filter((toolName) => toolName.startsWith('delete'))).toEqual([])
  })
})
