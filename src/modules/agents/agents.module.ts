import { Module } from '@nestjs/common'
import { AgentKitModule } from '../../shared/agent-kit/agent-kit.module.js'
import { KnowledgeModule } from '../knowledge/index.js'
import { ProfileModule } from '../profile/index.js'
import { ArgosAdvisorAgent } from './argos/argos-advisor.agent.js'
import { ArgosAgent } from './argos/argos.agent.js'
import { BulkReaderAgent } from './bulk-reader/bulk-reader.agent.js'
import { BulkReaderToolProvider } from './bulk-reader/bulk-reader.tool-provider.js'
import { ConversationalAgent } from './conversational/conversational.agent.js'
import { DebateOpinionAgent } from './debate/debate-opinion.agent.js'
import { DebateSynthesisAgent } from './debate/debate-synthesis.agent.js'
import { DeveloperAgent } from './developer/developer.agent.js'
import { DocumentationAgent } from './documentation/documentation.agent.js'
import { ConversationSummarizerAgent } from './conversation-summarizer/conversation-summarizer.agent.js'
import { FinalizerAgent } from './finalizer/finalizer.agent.js'
import { LearningPathArchitectAgent } from './learning-path-architect/learning-path-architect.agent.js'
import { LibraryAgentKnowledgeAdapter } from './knowledge/library-agent-knowledge.adapter.js'
import { PersonalProfileTools } from './profile/personal-profile.tools.js'
import { MachineOperatorAgent } from './machine-operator/machine-operator.agent.js'
import { MachineTaskOperatorAgent } from './machine-operator/machine-task-operator.agent.js'
import { MastersAdvisorAgent } from './masters-advisor/masters-advisor.agent.js'
import { ProjectManagerAgent } from './project-manager/project-manager.agent.js'
import { ReviewerAgent } from './reviewer/reviewer.agent.js'
import { StudyGuideAgent } from './study-guide/study-guide.agent.js'
import { SupervisorAgent } from './supervisor/supervisor.agent.js'

const agents = [
  ConversationalAgent,
  SupervisorAgent,
  DeveloperAgent,
  ReviewerAgent,
  DocumentationAgent,
  FinalizerAgent,
  ConversationSummarizerAgent,
  LearningPathArchitectAgent,
  StudyGuideAgent,
  MastersAdvisorAgent,
  ProjectManagerAgent,
  DebateOpinionAgent,
  DebateSynthesisAgent,
  ArgosAgent,
  ArgosAdvisorAgent,
  MachineOperatorAgent,
  MachineTaskOperatorAgent,
  BulkReaderAgent,
]

@Module({
  imports: [AgentKitModule.register({ imports: [KnowledgeModule], agentKnowledgeAdapter: LibraryAgentKnowledgeAdapter }), ProfileModule],
  providers: [...agents, PersonalProfileTools, BulkReaderToolProvider],
  // AgentKitModule reexportado: o módulo machine registra o Hermes no AgentToolProviderRegistry.
  exports: [...agents, AgentKitModule],
})
export class AgentsModule {}
