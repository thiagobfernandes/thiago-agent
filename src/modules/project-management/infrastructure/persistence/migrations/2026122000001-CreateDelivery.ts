import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateDelivery2026122000001 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`DO $$ BEGIN
 IF to_regtype('agent_executions_agent_role_enum') IS NOT NULL THEN
 ALTER TYPE agent_executions_agent_role_enum ADD VALUE IF NOT EXISTS 'project_manager';
 END IF;
 END $$;`)
    await runner.query(`CREATE TABLE integration_events(id text PRIMARY KEY,project_id uuid NOT NULL REFERENCES projects(id),type text NOT NULL,resource_id text NOT NULL,created_at timestamptz NOT NULL);
 CREATE TYPE integration_outbox_status_enum AS ENUM ('pending','done','skipped','failed');
 CREATE TABLE integration_outbox (
 id uuid PRIMARY KEY,target text NOT NULL,operation text NOT NULL,idempotency_key text NOT NULL,
 payload jsonb NOT NULL DEFAULT '{}',status integration_outbox_status_enum NOT NULL,attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL,last_error text,created_at timestamptz NOT NULL,processed_at timestamptz);
 CREATE UNIQUE INDEX idx_integration_outbox_idempotency_key ON integration_outbox(idempotency_key);
 CREATE INDEX idx_integration_outbox_status_next_attempt_at ON integration_outbox(status,next_attempt_at);
 CREATE TYPE agent_conversations_provider_enum AS ENUM ('slack');
 CREATE TABLE agent_conversations(id uuid PRIMARY KEY, provider agent_conversations_provider_enum NOT NULL,
 thread_key text NOT NULL,channel_id text NOT NULL,thread_ts text NOT NULL,created_at timestamptz NOT NULL);
 CREATE UNIQUE INDEX idx_agent_conversations_provider_thread_key ON agent_conversations(provider,thread_key);
 CREATE TYPE agent_messages_type_enum AS ENUM ('TASK_ASSIGNED','TASK_ACCEPTED','TASK_STARTED','PROGRESS_UPDATE','QUESTION','ANSWER','BLOCKER','REVIEW_REQUEST','REVIEW_APPROVED','CHANGES_REQUESTED','TECHNICAL_DECISION','DOCUMENTATION_REQUEST','TASK_COMPLETED','TASK_FAILED','ESCALATION','DAILY_REPORT');
 CREATE TABLE agent_messages(id uuid PRIMARY KEY,project_id uuid,project_task_id uuid,task_code text,execution_id uuid,
 correlation_id text NOT NULL,causation_id text,sender_agent_id text NOT NULL,recipient_agent_id text,type agent_messages_type_enum NOT NULL,
 content text NOT NULL,requires_response boolean NOT NULL DEFAULT false,dedupe_key text NOT NULL,external_channel text,thread_key text,created_at timestamptz NOT NULL);
 CREATE UNIQUE INDEX idx_agent_messages_dedupe_key ON agent_messages(dedupe_key);
 CREATE INDEX idx_agent_messages_correlation_id_created_at ON agent_messages(correlation_id,created_at);
 CREATE INDEX idx_agent_messages_project_task_id ON agent_messages(project_task_id);
 CREATE UNIQUE INDEX idx_projects_board ON projects ((integrations->'trello'->>'boardId'));
 CREATE UNIQUE INDEX idx_projects_channel ON projects ((integrations->'slack'->>'channelId'));
 CREATE INDEX idx_project_tasks_execution ON project_tasks USING gin(execution_task_ids);`)
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP INDEX idx_project_tasks_execution,idx_projects_channel,idx_projects_board;
 DROP TABLE integration_events,agent_messages,agent_conversations,integration_outbox;
 DROP TYPE agent_messages_type_enum,agent_conversations_provider_enum,integration_outbox_status_enum;`)
  }
}
