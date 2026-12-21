import { Entity, PrimaryColumn, Column, CreateDateColumn } from 'typeorm'

@Entity('workflow_steps')
export class WorkflowStepOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'task_id' }) taskId: string
  @PrimaryColumn({ type: 'text', name: 'node_key' }) nodeKey: string
  @Column({ type: 'jsonb', nullable: true }) result: Record<string, unknown> | null
  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' }) createdAt: Date
}
