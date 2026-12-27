import type { MigrationInterface, QueryRunner } from 'typeorm'

// Colunas opcionais: execução antiga fica sem sinal registrado, e isso aparece como indisponível.
export class ExecutionSignals2026122700001 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE IF EXISTS agent_executions ADD COLUMN IF NOT EXISTS last_heartbeat_at timestamptz, ADD COLUMN IF NOT EXISTS last_progress_at timestamptz',
    )
    await runner.query(
      'CREATE TABLE IF NOT EXISTS execution_recoveries (id uuid PRIMARY KEY, execution_task_id uuid NOT NULL, project_task_id uuid, action text NOT NULL, attempt int NOT NULL, reason text NOT NULL, created_at timestamptz NOT NULL)',
    )
    await runner.query(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_execution_recoveries_execution_task_id_action_attempt ON execution_recoveries(execution_task_id, action, attempt)',
    )
    await runner.query('CREATE INDEX IF NOT EXISTS idx_execution_recoveries_created_at ON execution_recoveries(created_at)')
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE execution_recoveries')
    await runner.query('ALTER TABLE IF EXISTS agent_executions DROP COLUMN last_heartbeat_at, DROP COLUMN last_progress_at')
  }
}
