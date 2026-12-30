import { EXECUTION_SAMPLE_CTE } from '../../../project-management/index.js'
import { CostDimensionEnum } from '../../domain/types/execution-health.type.js'

// Resposta gravada antes do registro de decisões era cortada em 1500 caracteres sem aviso.
const LEGACY_ANSWER_SQL = `(t.request LIKE '%parou com uma pergunta ao proprietário%'
    AND length(split_part(split_part(t.request, 'Resposta do proprietário: ', 2), E'\\nSiga com essa resposta', 1)) >= 1500
    AND NOT EXISTS (SELECT 1 FROM human_decisions d WHERE d.project_task_id = pt.id))`

const SNAPSHOT_COLUMNS = `t.id AS execution_task_id, t.status::text AS execution_status, t.created_at, t.started_at, t.updated_at,
  coalesce(jsonb_array_length(pt.execution_task_ids), 1) AS attempt,
  pt.id AS project_task_id, pt.code, pt.title, pt.status::text AS task_status, pt.blocked_reason, pt.project_id,
  pt.type::text AS task_type, pt.operation->>'category' AS operation_category,
  p.name AS project_name, p.account::text AS account,
  card.id IS NOT NULL AS card_sync_pending, card.last_error AS card_sync_error,
  step.node_key AS last_step_key, step.created_at AS last_step_at,
  agent.id AS agent_execution_id, agent.agent_role::text AS agent_role, agent.status::text AS agent_status, agent.model AS agent_model,
  agent.started_at AS agent_started_at, agent.last_heartbeat_at, agent.last_progress_at,
  recovery.total AS recoveries, recovery.last_at AS last_recovery_at,
  coalesce(${LEGACY_ANSWER_SQL}, false) AS legacy_answer_truncated`

const SNAPSHOT_JOINS = `
LEFT JOIN projects p ON p.id = pt.project_id
LEFT JOIN LATERAL (SELECT o.id, o.last_error FROM integration_outbox o
  WHERE o.target = 'trello' AND o.operation = 'card.sync' AND o.status = 'pending' AND o.payload->>'projectTaskId' = pt.id::text LIMIT 1) card ON true
LEFT JOIN LATERAL (SELECT s.node_key, s.created_at FROM workflow_steps s WHERE s.task_id = t.id ORDER BY s.created_at DESC LIMIT 1) step ON true
LEFT JOIN LATERAL (SELECT a.* FROM agent_executions a WHERE a.task_id = t.id ORDER BY a.started_at DESC LIMIT 1) agent ON true
LEFT JOIN LATERAL (SELECT count(*)::int AS total, max(r.created_at) AS last_at FROM execution_recoveries r
  WHERE r.execution_task_id = t.id AND r.action = 'requeued') recovery ON true`

// Só a execução vigente conta: a que foi substituída por uma resposta ou retomada não é órfã.
export const OPEN_EXECUTIONS_SQL = `SELECT ${SNAPSHOT_COLUMNS}
FROM tasks t
LEFT JOIN project_tasks pt ON pt.execution_task_ids ? t.id::text
${SNAPSHOT_JOINS}
WHERE (pt.id IS NULL OR pt.execution_task_ids->>-1 = t.id::text)
  AND (t.status IN ('QUEUED', 'RUNNING') OR pt.status IN ('todo', 'in_development', 'in_review', 'documentation'))
ORDER BY t.created_at`

export const TASK_BY_CODE_SQL = `SELECT ${SNAPSHOT_COLUMNS}
FROM project_tasks pt
LEFT JOIN tasks t ON t.id::text = pt.execution_task_ids->>-1
${SNAPSHOT_JOINS}
WHERE pt.code = $1`

export const TASK_DETAILS_SQL = `SELECT pt.code, pt.title, pt.objective, pt.status::text AS task_status, pt.execution_task_ids->>-1 AS execution_task_id, plan.plan_text
FROM project_tasks pt
LEFT JOIN LATERAL (SELECT r.plan_text FROM plan_revisions r WHERE r.demand_id = pt.demand_id ORDER BY r.revision DESC LIMIT 1) plan ON true
WHERE pt.code = $1`

export const TASK_STEPS_SQL = `SELECT node_key, result FROM workflow_steps WHERE task_id = $1 AND result IS NOT NULL ORDER BY created_at`

export const RUNNING_AGENTS_SQL = `SELECT a.id, a.agent_role::text AS agent_role, a.status::text AS status, a.model, a.started_at, a.last_heartbeat_at, a.last_progress_at, pt.code
FROM agent_executions a
LEFT JOIN project_tasks pt ON pt.execution_task_ids ? a.task_id::text
WHERE a.status = 'RUNNING' ORDER BY a.started_at`

export const TIMELINE_SQL = `WITH task_executions AS (
  SELECT job.id, job.position FROM project_tasks pt CROSS JOIN LATERAL jsonb_array_elements_text(pt.execution_task_ids) WITH ORDINALITY AS job(id, position) WHERE pt.id = $1
)
SELECT * FROM (
  SELECT created_at AS at, summary FROM task_activities WHERE project_task_id = $1
  UNION ALL SELECT a.started_at, a.agent_role::text || ' começou (execução ' || e.position || ')' FROM agent_executions a JOIN task_executions e ON e.id = a.task_id::text
  UNION ALL SELECT a.finished_at, a.agent_role::text || CASE a.status::text WHEN 'COMPLETED' THEN ' terminou' ELSE ' falhou' END
    FROM agent_executions a JOIN task_executions e ON e.id = a.task_id::text WHERE a.finished_at IS NOT NULL
  UNION ALL SELECT created_at, 'pergunta ' || question_version || ' ao dono' FROM human_decisions WHERE project_task_id = $1
  UNION ALL SELECT answered_at, 'resposta do dono à pergunta ' || question_version FROM human_decisions WHERE project_task_id = $1 AND answered_at IS NOT NULL
  UNION ALL SELECT f.created_at, 'falha: ' || f.kind FROM task_failures f JOIN task_executions e ON e.id = f.task_id::text
  UNION ALL SELECT r.created_at, 'vigia ' || CASE r.action WHEN 'requeued' THEN 'recolocou na fila' WHEN 'escalated' THEN 'avisou você: não dava para resolver sozinho' ELSE 'avisou você: sem avanço' END FROM execution_recoveries r JOIN task_executions e ON e.id = r.execution_task_id::text
) timeline ORDER BY at DESC LIMIT $2`

export const TOOL_USAGE_SQL = `SELECT e.metadata->>'toolName' AS tool_name, count(*)::int AS calls
FROM agent_execution_events e JOIN agent_executions a ON a.id = e.execution_id
WHERE a.task_id = $1 AND e.event_type = 'TOOL_REQUESTED' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`

const COST_DIMENSIONS: Record<CostDimensionEnum, string> = {
  [CostDimensionEnum.ACCOUNT]: "coalesce(a.metadata->>'account', 'não registrada')",
  [CostDimensionEnum.PROJECT]: "coalesce(p.name, CASE WHEN s.task_id IS NULL THEN 'conversas' ELSE 'sem projeto' END)",
  [CostDimensionEnum.DEMAND]: "coalesce(root.code, 'sem demanda')",
  [CostDimensionEnum.TASK]: "coalesce(pt.code, 'sem tarefa')",
  [CostDimensionEnum.EXECUTION]: "coalesce('execução ' || job.position, 'sem execução')",
  [CostDimensionEnum.AGENT]: 's.agent_id',
  [CostDimensionEnum.PROVIDER]: 'a.provider::text',
  [CostDimensionEnum.MODEL]: "coalesce(s.model, 'não registrado')",
  [CostDimensionEnum.OPERATION]: "coalesce(a.metadata->>'operation', 'não registrada')",
}

// A dimensão vem de um enum fechado, nunca do texto do usuário.
export function buildCostSql(dimension: CostDimensionEnum): string {
  return `WITH ${EXECUTION_SAMPLE_CTE}
SELECT ${COST_DIMENSIONS[dimension]} AS label, count(*)::int AS executions,
  sum(s.input_tokens + s.output_tokens + s.cache_read_input_tokens + s.cache_creation_input_tokens)::float AS tokens,
  sum(s.cache_read_input_tokens)::float AS cache_read_tokens,
  coalesce(sum(s.known_cost_usd), 0)::float AS known_cost_usd, count(*) FILTER (WHERE NOT s.cost_known)::int AS unknown_cost_executions
FROM execution_sample s
JOIN agent_executions a ON a.id = s.id
LEFT JOIN projects p ON p.id = s.project_id
LEFT JOIN LATERAL (SELECT task.id, task.code, task.execution_task_ids FROM project_tasks task WHERE task.execution_task_ids ? s.task_id::text LIMIT 1) pt ON true
LEFT JOIN LATERAL (SELECT position FROM jsonb_array_elements_text(pt.execution_task_ids) WITH ORDINALITY AS item(id, position) WHERE item.id = s.task_id::text) job ON true
LEFT JOIN project_tasks root ON root.id = s.demand_id
WHERE ($3::uuid IS NULL OR pt.id = $3::uuid)
GROUP BY 1 ORDER BY known_cost_usd DESC, tokens DESC`
}

export const FLOW_METRICS_SQL = `SELECT
  (SELECT count(*)::int FROM tasks WHERE finished_at >= $1) AS finished_tasks,
  (SELECT count(*)::int FROM tasks t JOIN project_tasks pt ON pt.execution_task_ids->>-1 = t.id::text WHERE t.finished_at >= $1 AND pt.status = 'done') AS delivered_tasks,
  (SELECT count(DISTINCT s.task_id)::int FROM workflow_steps s JOIN tasks t ON t.id = s.task_id
    WHERE t.finished_at >= $1 AND s.node_key LIKE 'reviewer:%' AND s.result->'reviewVerdict'->>'approved' = 'false') AS reworked_tasks,
  (SELECT count(*)::int FROM human_decisions WHERE answered_at >= $1) AS answered_decisions,
  (SELECT avg(extract(epoch FROM answered_at - created_at) * 1000)::float FROM human_decisions WHERE answered_at >= $1 AND answered_at > created_at + interval '1 second') AS average_human_wait_ms`

export const RECOVERIES_SQL = `SELECT r.*, pt.code FROM execution_recoveries r LEFT JOIN project_tasks pt ON pt.id = r.project_task_id
WHERE r.created_at >= $1 ORDER BY r.created_at`

export const APPEND_RECOVERY_SQL = `INSERT INTO execution_recoveries (id, execution_task_id, project_task_id, action, attempt, reason, created_at)
VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING RETURNING id`

export const INTERRUPT_STALE_AGENTS_SQL = `WITH interrupted AS (
  UPDATE agent_executions SET status = 'FAILED', finished_at = now(), updated_at = now(),
    error_message = 'interrompida: o processo que rodava o agente parou de dar sinal',
    metadata = metadata || '{"costAvailable": false, "interrupted": true}'::jsonb
  WHERE status = 'RUNNING' AND coalesce(last_heartbeat_at, started_at) < $1 RETURNING id)
SELECT count(*)::int AS total FROM interrupted`
