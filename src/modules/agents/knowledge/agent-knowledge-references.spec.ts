import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Module } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { AgentKnowledgePort } from '../../../shared/agent-kit/application/ports/agent-knowledge.port.js'
import { AgentContextComposerService } from '../../../shared/agent-kit/application/services/agent-context-composer.service.js'
import { KnowledgeModule } from '../../knowledge/index.js'
import { ConversationalDefinition } from '../conversational/conversational.definition.js'
import { DeveloperDefinition } from '../developer/developer.definition.js'
import { DocumentationDefinition } from '../documentation/documentation.definition.js'
import { FinalizerDefinition } from '../finalizer/finalizer.definition.js'
import { LearningPathArchitectDefinition } from '../learning-path-architect/learning-path-architect.definition.js'
import { MastersAdvisorDefinition } from '../masters-advisor/masters-advisor.definition.js'
import {
  ProjectManagerAnswerDefinition,
  ProjectManagerPlanningDefinition,
  ProjectManagerRoadmapDefinition,
} from '../project-manager/project-manager.definition.js'
import { ReviewerDefinition } from '../reviewer/reviewer.definition.js'
import { StudyGuideDefinition } from '../study-guide/study-guide.definition.js'
import { SupervisorDefinition } from '../supervisor/supervisor.definition.js'
import { LibraryAgentKnowledgeAdapter } from './library-agent-knowledge.adapter.js'

@Module({
  imports: [KnowledgeModule],
  providers: [AgentContextComposerService, { provide: AgentKnowledgePort, useClass: LibraryAgentKnowledgeAdapter }],
})
class AgentKnowledgeTestModule {}

async function buildComposer(): Promise<AgentContextComposerService> {
  const testingModule = await Test.createTestingModule({ imports: [AgentKnowledgeTestModule] }).compile()
  return testingModule.get(AgentContextComposerService, { strict: false })
}

function extractKnowledgeIds(systemPrompt: string): string[] {
  return [...systemPrompt.matchAll(/^<knowledge id="(.+)">$/gm)].map((knowledgeMatch) => knowledgeMatch[1])
}

import { buildDebateOpinionDefinition } from '../debate/debate-opinion.definition.js'
import { DebatePerspectiveEnum } from '../debate/debate-perspective.enum.js'
import { DebateSynthesisDefinition } from '../debate/debate-synthesis.definition.js'
const definitions = [
  ConversationalDefinition,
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
].map(({ name, systemPrompt, knowledge }) => ({ name, definition: { ...FinalizerDefinition, name, systemPrompt, knowledge } }))

// Usa a biblioteca real: um id errado numa definição quebra aqui, e não no meio de uma task.
describe('agent knowledge references', () => {
  it.each(definitions)('should give $name its own instructions plus exactly the knowledge it declares', async ({ definition }) => {
    const agentContextComposer = await buildComposer()

    const systemPrompt = await agentContextComposer.composeSystemPrompt(definition)

    expect(systemPrompt.startsWith(definition.systemPrompt)).toBe(true)
    expect(extractKnowledgeIds(systemPrompt)).toEqual(definition.knowledge)
  })
})

describe('knowledge library', () => {
  const MAX_WORDS = 800

  it.each(definitions)('should give $name the rules about security and reliable information', ({ definition }) => {
    expect(definition.knowledge).toEqual(expect.arrayContaining(['global/security', 'global/grounding']))
  })

  it('should keep every file titled, within the size limit and without hidden characters', async () => {
    const fileNames = (await readdir('knowledge', { recursive: true })).filter((fileName) => fileName.endsWith('.md') && fileName !== 'README.md')

    expect(fileNames.length).toBeGreaterThan(0)
    for (const fileName of fileNames) {
      const content = await readFile(path.join('knowledge', fileName), 'utf8')
      expect(content, fileName).toMatch(/^# \S/m)
      expect(content, fileName).not.toMatch(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/)
      expect(content.split(/\s+/).length, fileName).toBeLessThanOrEqual(MAX_WORDS)
    }
  })
})

describe('new knowledge file', () => {
  let libraryPath: string

  beforeEach(async () => {
    libraryPath = await mkdtemp(path.join(tmpdir(), 'knowledge-'))
    vi.stubEnv('KNOWLEDGE_PATH', libraryPath)
    await mkdir(path.join(libraryPath, 'engineering'))
    await writeFile(path.join(libraryPath, 'engineering/caching.md'), 'Defina sempre um TTL.')
    await writeFile(path.join(libraryPath, 'engineering/queues.md'), 'Consumidores são idempotentes.')
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(libraryPath, { recursive: true, force: true })
  })

  it('should reach every agent that references it, without the files nobody asked for', async () => {
    const agentContextComposer = await buildComposer()
    const knowledge = ['engineering/caching']

    const developerPrompt = await agentContextComposer.composeSystemPrompt({ ...DeveloperDefinition, knowledge })
    const reviewerPrompt = await agentContextComposer.composeSystemPrompt({ ...ReviewerDefinition, knowledge })

    for (const systemPrompt of [developerPrompt, reviewerPrompt]) {
      expect(systemPrompt).toContain('Defina sempre um TTL.')
      expect(systemPrompt).not.toContain('Consumidores são idempotentes.')
    }
  })
})
