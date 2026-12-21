import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm'

@Entity('task_failures')
@Index('idx_task_failures_task_id_resolved_at', ['taskId', 'resolvedAt'])
export class TaskFailureOrmEntity {
  @PrimaryGeneratedColumn('uuid') id: string
  @Column({ type: 'uuid', name: 'task_id' }) taskId: string
  @Column({ type: 'text', name: 'node_key', nullable: true }) nodeKey: string | null
  @Column({ type: 'text' }) kind: string
  @Column({ type: 'text' }) action: string
  @Column({ type: 'text' }) message: string
  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' }) createdAt: Date
  @Column({ type: 'timestamptz', name: 'resolved_at', nullable: true }) resolvedAt: Date | null
}
