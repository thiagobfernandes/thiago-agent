import { Column, Entity, PrimaryColumn } from 'typeorm'

@Entity('integration_events')
export class IntegrationEventOrmEntity {
  @PrimaryColumn({ type: 'text' }) id: string
  @Column({ type: 'uuid', name: 'project_id' }) projectId: string
  @Column({ type: 'text' }) type: string
  @Column({ type: 'text', name: 'resource_id' }) resourceId: string
  @Column({ type: 'timestamptz', name: 'created_at' }) createdAt: Date
}
