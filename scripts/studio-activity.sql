CREATE TABLE IF NOT EXISTS studio_actions (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 execution_id uuid NOT NULL REFERENCES agent_executions(id) ON DELETE CASCADE,
 call_key uuid NOT NULL,
 phase text NOT NULL,
 details jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(execution_id, call_key, phase)
);
CREATE INDEX IF NOT EXISTS studio_actions_recent ON studio_actions(execution_id,seq DESC);
CREATE INDEX IF NOT EXISTS studio_actions_expiry ON studio_actions(created_at);
CREATE INDEX IF NOT EXISTS studio_inbound_request ON inbound_events(request_message_id) WHERE request_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS studio_recent_runs ON agent_executions ((status='RUNNING') DESC,started_at DESC,id);
