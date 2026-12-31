import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import type { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import type { DevSessionStatusEnum } from '../../domain/enums/dev-session-status.enum.js'
import type { DevSessionType } from '../../domain/types/dev-session.type.js'

@Entity('dev_sessions')
@Index('idx_dev_sessions_owner_id_updated_at', ['ownerId', 'updatedAt'])
export class DevSessionOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'text', name: 'owner_id' })
  ownerId: string

  @Column({ type: 'text', name: 'project_slug' })
  projectSlug: string

  @Column({ type: 'text', name: 'project_name' })
  projectName: string

  @Column({ type: 'text', name: 'account' })
  account: AgentAccountEnum

  @Column({ type: 'text', name: 'workspace_path' })
  workspacePath: string

  @Column({ type: 'text', name: 'branch', nullable: true })
  branch: string | null

  @Column({ type: 'text', name: 'claude_session_id', nullable: true })
  claudeSessionId: string | null

  @Column({ type: 'text', name: 'status' })
  status: DevSessionStatusEnum

  @Column({ type: 'boolean', name: 'running' })
  running: boolean

  @Column({ type: 'jsonb', name: 'handled_message_ids' })
  handledMessageIds: string[]

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date

  static fromModel(devSession: DevSessionType): DevSessionOrmEntity {
    const devSessionOrmEntity = new DevSessionOrmEntity()
    devSessionOrmEntity.id = devSession.id
    devSessionOrmEntity.ownerId = devSession.ownerId
    devSessionOrmEntity.projectSlug = devSession.projectSlug
    devSessionOrmEntity.projectName = devSession.projectName
    devSessionOrmEntity.account = devSession.account
    devSessionOrmEntity.workspacePath = devSession.workspacePath
    devSessionOrmEntity.branch = devSession.branch ?? null
    devSessionOrmEntity.claudeSessionId = devSession.claudeSessionId ?? null
    devSessionOrmEntity.status = devSession.status
    devSessionOrmEntity.running = devSession.running
    devSessionOrmEntity.handledMessageIds = devSession.handledMessageIds
    devSessionOrmEntity.createdAt = devSession.createdAt
    devSessionOrmEntity.updatedAt = devSession.updatedAt
    return devSessionOrmEntity
  }

  toModel(): DevSessionType {
    return {
      id: this.id,
      ownerId: this.ownerId,
      projectSlug: this.projectSlug,
      projectName: this.projectName,
      account: this.account,
      workspacePath: this.workspacePath,
      branch: this.branch ?? undefined,
      claudeSessionId: this.claudeSessionId ?? undefined,
      status: this.status,
      running: this.running,
      handledMessageIds: this.handledMessageIds,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    }
  }
}
