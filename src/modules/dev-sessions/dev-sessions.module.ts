import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { DevSessionRuntimePort } from '../../shared/agent-kit/application/ports/dev-session-runtime.port.js'
import { ClaudeDevSessionRuntime } from '../../shared/agent-kit/infrastructure/claude-dev-session.runtime.js'
import { ProjectManagementModule } from '../project-management/index.js'
import { DevSessionService } from './application/services/dev-session.service.js'
import { DevSessionRepositoryPort } from './domain/ports/dev-session.repository.port.js'
import { DevWorkspacePort } from './domain/ports/dev-workspace.port.js'
import { GitWorktreeDevWorkspaceAdapter } from './infrastructure/git-worktree.dev-workspace.adapter.js'
import { DevSessionOrmEntity } from './infrastructure/persistence/dev-session.orm-entity.js'
import { DevSessionTypeormRepository } from './infrastructure/persistence/dev-session.typeorm.repository.js'

@Module({
  imports: [TypeOrmModule.forFeature([DevSessionOrmEntity]), ProjectManagementModule],
  providers: [
    DevSessionService,
    { provide: DevSessionRuntimePort, useClass: ClaudeDevSessionRuntime },
    { provide: DevSessionRepositoryPort, useClass: DevSessionTypeormRepository },
    { provide: DevWorkspacePort, useClass: GitWorktreeDevWorkspaceAdapter },
  ],
  exports: [DevSessionService],
})
export class DevSessionsModule {}
