import { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateProjectManagement2026122000000 implements MigrationInterface {
  name = 'CreateProjectManagement2026122000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE project_status_enum AS ENUM ('active', 'paused', 'archived')`)
    await queryRunner.query(`CREATE TYPE project_category_enum AS ENUM ('personal', 'academic', 'professional')`)
    await queryRunner.query(`CREATE TYPE project_priority_enum AS ENUM ('critical', 'high', 'medium', 'low')`)
    await queryRunner.query(
      `CREATE TYPE project_task_status_enum AS ENUM ('backlog', 'planning', 'awaiting_approval', 'todo', 'in_development', 'in_review', 'documentation', 'blocked', 'done', 'canceled')`,
    )
    await queryRunner.query(
      `CREATE TYPE project_task_type_enum AS ENUM ('feature', 'bug', 'refactoring', 'documentation', 'research', 'infrastructure', 'testing', 'technical_debt', 'improvement')`,
    )
    await queryRunner.query(
      `CREATE TYPE task_activity_type_enum AS ENUM ('created', 'status_changed', 'approved', 'execution_linked', 'external_update', 'completed', 'failed', 'canceled')`,
    )
    await queryRunner.query(`CREATE TYPE agent_account_enum AS ENUM ('personal', 'work')`)
    await queryRunner.query(
      `CREATE TYPE agent_role_enum AS ENUM ('conversational', 'supervisor', 'developer', 'reviewer', 'documentation', 'finalizer', 'learning_path_architect', 'study_guide', 'masters_advisor', 'project_manager')`,
    )
    await queryRunner.query(`CREATE TABLE projects (
      id uuid PRIMARY KEY, name text NOT NULL, slug text NOT NULL UNIQUE, task_prefix varchar(6) NOT NULL UNIQUE,
      description text, objectives jsonb NOT NULL DEFAULT '[]', status project_status_enum NOT NULL DEFAULT 'active',
      category project_category_enum NOT NULL, priority project_priority_enum NOT NULL DEFAULT 'medium',
      repository_url text, workspace_path text, knowledge_context text, account agent_account_enum NOT NULL,
      available_agents jsonb NOT NULL DEFAULT '[]', integrations jsonb NOT NULL DEFAULT '{}', settings jsonb NOT NULL DEFAULT '{}',
      created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
    )`)
    await queryRunner.query(`CREATE INDEX idx_projects_status ON projects(status)`)
    await queryRunner.query(
      `CREATE TABLE project_task_counters (project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, next_number integer NOT NULL DEFAULT 0)`,
    )
    await queryRunner.query(`CREATE TABLE project_tasks (
      id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), demand_id uuid NOT NULL,
      code text NOT NULL UNIQUE, title text NOT NULL, objective text, description text, type project_task_type_enum NOT NULL,
      priority project_priority_enum NOT NULL, status project_task_status_enum NOT NULL,
      functional_requirements jsonb NOT NULL DEFAULT '[]', technical_requirements jsonb NOT NULL DEFAULT '[]',
      acceptance_criteria jsonb NOT NULL DEFAULT '[]', checklist jsonb NOT NULL DEFAULT '[]', assigned_agent agent_role_enum,
      created_by text NOT NULL, parent_task_id uuid REFERENCES project_tasks(id), depends_on_task_ids jsonb NOT NULL DEFAULT '[]',
      execution_task_ids jsonb NOT NULL DEFAULT '[]', external_references jsonb NOT NULL DEFAULT '{}', result_summary text,
      blocked_reason text, total_cost_usd numeric(12,6) NOT NULL DEFAULT 0, version integer NOT NULL DEFAULT 1,
      created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
    )`)
    await queryRunner.query(`CREATE INDEX idx_project_tasks_project_status ON project_tasks(project_id, status)`)
    await queryRunner.query(`CREATE INDEX idx_project_tasks_demand_id ON project_tasks(demand_id)`)
    await queryRunner.query(`CREATE UNIQUE INDEX idx_project_tasks_trello_card_id ON project_tasks ((external_references -> 'trello' ->> 'cardId'))`)
    await queryRunner.query(`CREATE TABLE task_activities (
      id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), project_task_id uuid NOT NULL REFERENCES project_tasks(id),
      type task_activity_type_enum NOT NULL, actor text NOT NULL, from_status project_task_status_enum, to_status project_task_status_enum,
      summary text NOT NULL, created_at timestamptz NOT NULL
    )`)
    await queryRunner.query(`CREATE INDEX idx_task_activities_project_created ON task_activities(project_id, created_at)`)
    await queryRunner.query(`CREATE INDEX idx_task_activities_task_created ON task_activities(project_task_id, created_at)`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE task_activities`)
    await queryRunner.query(`DROP TABLE project_tasks`)
    await queryRunner.query(`DROP TABLE project_task_counters`)
    await queryRunner.query(`DROP TABLE projects`)
    for (const typeName of [
      'agent_role_enum',
      'agent_account_enum',
      'task_activity_type_enum',
      'project_task_type_enum',
      'project_task_status_enum',
      'project_priority_enum',
      'project_category_enum',
      'project_status_enum',
    ]) {
      await queryRunner.query(`DROP TYPE ${typeName}`)
    }
  }
}
