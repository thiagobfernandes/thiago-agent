import { DynamicModule, Module, ModuleMetadata, Type } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { AgentExecutionRepositoryPort } from './application/ports/agent-execution.repository.port.js'
import { AgentKnowledgePort } from './application/ports/agent-knowledge.port.js'
import { AgentRuntimePort } from './application/ports/agent-runtime.port.js'
import { AgentContextComposerService } from './application/services/agent-context-composer.service.js'
import { AgentExecutionTrackerService } from './application/services/agent-execution-tracker.service.js'
import { AgentToolProviderRegistry } from './application/services/agent-tool-provider.registry.js'
import { ClaudeAgentSdkRuntime } from './infrastructure/claude-agent-sdk.runtime.js'
import { AgentExecutionEventOrmEntity } from './infrastructure/persistence/agent-execution-event.orm-entity.js'
import { AgentExecutionEventTypeormRepository } from './infrastructure/persistence/agent-execution-event.typeorm.repository.js'
import { AgentExecutionOrmEntity } from './infrastructure/persistence/agent-execution.orm-entity.js'
import { AgentExecutionTypeormRepository } from './infrastructure/persistence/agent-execution.typeorm.repository.js'

type AgentKitModuleOptionsType = {
  imports: ModuleMetadata['imports']
  agentKnowledgeAdapter: Type<AgentKnowledgePort>
}

@Module({
  imports: [TypeOrmModule.forFeature([AgentExecutionOrmEntity, AgentExecutionEventOrmEntity])],
  providers: [
    AgentContextComposerService,
    AgentExecutionTrackerService,
    AgentToolProviderRegistry,
    AgentExecutionEventTypeormRepository,
    { provide: AgentExecutionRepositoryPort, useClass: AgentExecutionTypeormRepository },
    { provide: AgentRuntimePort, useClass: ClaudeAgentSdkRuntime },
  ],
  exports: [AgentRuntimePort, AgentToolProviderRegistry],
})
export class AgentKitModule {
  // O kernel não conhece módulos de feature: quem o usa informa de onde vem o conhecimento dos agentes.
  static register(agentKitModuleOptions: AgentKitModuleOptionsType): DynamicModule {
    return {
      module: AgentKitModule,
      imports: agentKitModuleOptions.imports,
      providers: [{ provide: AgentKnowledgePort, useClass: agentKitModuleOptions.agentKnowledgeAdapter }],
    }
  }
}
