import { EXECUTION_SAMPLE_CTE } from '../../../project-management/index.js'

// Consultas só de leitura do painel do dono, no padrão do execution-health: um retrato do que outros módulos gravaram.
// Custo vem do EXECUTION_SAMPLE_CTE ($1 início, $2 fim): sessão retomada não conta duas vezes e custo desconhecido não vira zero.

const OPEN_STATUSES = `('backlog', 'planning', 'awaiting_approval', 'todo', 'in_development', 'in_review', 'documentation', 'blocked')`
const ACTIVE_STATUSES = `('todo', 'in_development', 'in_review', 'documentation')`

const TASK_COLUMNS = `pt.id, pt.code, pt.title, pt.status::text AS status, pt.type::text AS type, pt.priority::text AS priority,
  p.slug AS project_slug, p.name AS project_name, root.code AS demand_code, pt.operation->>'category' AS operation_category,
  pt.assigned_agent::text, (SELECT summary FROM task_activities WHERE project_task_id=pt.id ORDER BY created_at DESC,id DESC LIMIT 1) AS progress, pt.blocked_reason, t.status::text AS execution_status, agent.agent_role::text AS current_agent, agent.status::text AS current_agent_status,
  pt.total_cost_usd::float AS total_cost_usd, pt.created_at, pt.updated_at`

const TASK_JOINS = `JOIN projects p ON p.id = pt.project_id
LEFT JOIN project_tasks root ON root.id = pt.demand_id AND root.id <> pt.id
LEFT JOIN tasks t ON t.id::text = pt.execution_task_ids->>-1
LEFT JOIN LATERAL (SELECT a.agent_role, a.status FROM agent_executions a WHERE a.task_id = t.id ORDER BY a.started_at DESC LIMIT 1) agent ON true`

const RUN_COLUMNS = `s.id, s.task_id::text AS execution_task_id, run_task.code AS task_code,run_task.slug AS project, s.agent_id, s.agent_role, a.provider::text AS provider,
  s.model, s.status, s.started_at, a.finished_at, s.duration_ms, s.turns, a.total_tokens, s.known_cost_usd::float AS cost_usd`

const RUN_JOINS = `JOIN agent_executions a ON a.id = s.id
LEFT JOIN LATERAL (SELECT task.code,p.slug FROM project_tasks task JOIN projects p ON p.id=task.project_id WHERE task.execution_task_ids ? s.task_id::text ORDER BY task.id LIMIT 1) run_task ON true`

export const PROJECTS_SQL = `SELECT p.id, p.slug, p.name, p.category::text AS category, p.status::text AS status,
  count(pt.id) FILTER (WHERE pt.status IN ${OPEN_STATUSES})::int AS open_tasks,
  count(pt.id) FILTER (WHERE pt.status = 'awaiting_approval' AND pt.demand_id = pt.id)::int AS awaiting_approval,
  count(pt.id) FILTER (WHERE pt.status = 'blocked')::int AS blocked
FROM projects p LEFT JOIN project_tasks pt ON pt.project_id = p.id
WHERE p.status <> 'archived'
GROUP BY p.id ORDER BY p.name`

export const TASKS_SQL = `SELECT count(*) OVER()::int AS matching_total, md5(string_agg(pt.id::text || ':' || pt.xmin::text, ',' ) OVER (ORDER BY pt.updated_at DESC,pt.id ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)) AS revision, ${TASK_COLUMNS}
FROM project_tasks pt
${TASK_JOINS}
WHERE ($1::text IS NULL OR p.slug = $1) AND ($2::text[] IS NULL OR pt.status::text = ANY($2))
ORDER BY pt.updated_at DESC,pt.id LIMIT $3 OFFSET $4`

export const TASK_BY_CODE_SQL = `SELECT ${TASK_COLUMNS}, pt.objective, pt.description, pt.result_summary, pt.acceptance_criteria, pt.demand_id, pt.execution_task_ids
FROM project_tasks pt
${TASK_JOINS}
WHERE pt.code = $1`

export const DEMAND_TASKS_SQL = `SELECT ${TASK_COLUMNS}
FROM project_tasks pt
${TASK_JOINS}
WHERE pt.demand_id = $1
ORDER BY pt.code`

export const LATEST_PLAN_SQL = `SELECT revision, author, reason, plan_text, shown_at, approved_at FROM plan_revisions
WHERE demand_id = $1 ORDER BY revision DESC LIMIT 1`

export const EXECUTIONS_SQL = `SELECT t.id, job.position::int AS position, t.status::text AS status, t.result, t.failure_reason,
  t.total_cost_usd::float AS total_cost_usd, t.started_at, t.finished_at
FROM jsonb_array_elements_text($1::jsonb) WITH ORDINALITY AS job(id, position)
JOIN tasks t ON t.id::text = job.id
ORDER BY job.position DESC`

export const STEPS_SQL = `SELECT task_id::text AS task_id, node_key, created_at FROM workflow_steps WHERE task_id = ANY($1::uuid[]) ORDER BY created_at`

export const TASK_RUNS_SQL = `WITH ${EXECUTION_SAMPLE_CTE}
SELECT ${RUN_COLUMNS}
FROM execution_sample s
${RUN_JOINS}
WHERE s.task_id = ANY($3::uuid[])
ORDER BY s.started_at`

export const TASK_DECISIONS_SQL = `SELECT d.id, pt.code AS task_code, pt.title AS task_title, p.slug AS project_slug, d.question_version, d.question, d.options,
  d.status, d.response, d.created_at, d.answered_at
FROM human_decisions d JOIN project_tasks pt ON pt.id = d.project_task_id JOIN projects p ON p.id = pt.project_id
WHERE ($1::uuid IS NULL OR d.project_task_id = $1) AND ($2::text IS NULL OR d.status = $2)
ORDER BY d.created_at DESC LIMIT 100`

export const ACTIVITIES_SQL = `SELECT type::text AS type, summary, created_at FROM task_activities WHERE project_task_id = $1 ORDER BY created_at DESC LIMIT 50`

export const APPROVALS_SQL = `SELECT pt.code, pt.title, p.slug AS project_slug, p.name AS project_name, pt.updated_at,
  (SELECT count(*)::int FROM project_tasks child WHERE child.demand_id = pt.id) AS tasks,
  plan.revision, plan.author, plan.reason, plan.plan_text, plan.shown_at, plan.approved_at
FROM project_tasks pt JOIN projects p ON p.id = pt.project_id
LEFT JOIN LATERAL (SELECT r.* FROM plan_revisions r WHERE r.demand_id = pt.id ORDER BY r.revision DESC LIMIT 1) plan ON true
WHERE pt.status = 'awaiting_approval' AND pt.demand_id = pt.id
ORDER BY pt.updated_at DESC`

export const RUNS_SQL = `WITH ${EXECUTION_SAMPLE_CTE}
SELECT ${RUN_COLUMNS}
FROM execution_sample s
${RUN_JOINS}
WHERE ($3::text IS NULL OR s.agent_id = $3) AND ($4::text IS NULL OR s.status = $4)
ORDER BY s.started_at DESC LIMIT $5`

export const AGENTS_SQL = `WITH ${EXECUTION_SAMPLE_CTE}
SELECT s.agent_id, s.agent_role, count(*)::int AS executions,
  count(*) FILTER (WHERE s.status = 'FAILED')::int AS failures, count(*) FILTER (WHERE s.status = 'RUNNING')::int AS running,
  coalesce(sum(s.input_tokens + s.output_tokens + s.cache_read_input_tokens + s.cache_creation_input_tokens), 0)::float AS total_tokens,
  coalesce(sum(s.known_cost_usd), 0)::float AS cost_usd, count(*) FILTER (WHERE NOT s.cost_known)::int AS unknown_cost_executions,
  max(s.started_at) AS last_run_at, coalesce(array_agg(DISTINCT s.model) FILTER (WHERE s.model IS NOT NULL), '{}') AS models
FROM execution_sample s
GROUP BY s.agent_id, s.agent_role ORDER BY max(s.started_at) DESC`

export const OVERVIEW_TOTALS_SQL = `WITH ${EXECUTION_SAMPLE_CTE}
SELECT count(*)::int AS executions, coalesce(sum(known_cost_usd), 0)::float AS cost_usd,
  count(*) FILTER (WHERE NOT cost_known)::int AS unknown_cost_executions
FROM execution_sample`

export const OVERVIEW_COUNTS_SQL = `SELECT
  (SELECT count(*)::int FROM human_decisions WHERE status = 'pending') AS pending_decisions,
  (SELECT count(*)::int FROM project_tasks WHERE status = 'awaiting_approval' AND demand_id = id) AS awaiting_approval,
  (SELECT count(*)::int FROM project_tasks WHERE status = 'blocked') AS blocked_tasks,
  (SELECT count(*)::int FROM project_tasks WHERE status IN ${ACTIVE_STATUSES}) AS active_tasks`

export const BLOCKED_TASKS_SQL = `SELECT ${TASK_COLUMNS}
FROM project_tasks pt
${TASK_JOINS}
WHERE pt.status = 'blocked'
ORDER BY pt.updated_at DESC`

export const MESSAGES_SQL = `SELECT m.id, e.event_id AS command_id,e.status::text AS turn_status,root.code AS demand_code,root.status::text AS demand_status, m.role::text AS role, m.text, m.task_id::text AS task_id, m.created_at,
 (SELECT json_agg(r) FROM (SELECT a.id,a.agent_role AS "agentRole",a.agent_id AS "agentId",a.task_id AS "executionTaskId",a.provider,a.model,a.status,a.started_at AS "startedAt",a.duration_ms AS "durationMs"
 FROM agent_executions a
 WHERE a.task_id=ANY(array_append(
   ARRAY(SELECT job.id::uuid FROM project_tasks child
     CROSS JOIN LATERAL jsonb_array_elements_text(child.execution_task_ids) job(id)
     WHERE root.id IS NOT NULL AND child.project_id=root.project_id AND (child.id=root.id OR child.demand_id=root.id)),
   m.task_id)) ORDER BY a.started_at DESC,a.id LIMIT 51) r) AS linked_runs
FROM conversation_messages m JOIN conversations c ON c.id = m.conversation_id
LEFT JOIN inbound_events e ON e.channel='WHATSAPP' AND e.requester_id=c.requester_id AND e.request_message_id=m.id AND e.event_id ~ '^studio-[a-f0-9-]{36}$'
LEFT JOIN inbound_events response ON response.channel='WHATSAPP' AND response.requester_id=c.requester_id AND response.reply_message_id=m.id
LEFT JOIN project_tasks root ON root.id=response.studio_demand_id
WHERE c.requester_id = $1 AND c.channel='WHATSAPP' AND ($2::timestamptz IS NULL OR m.created_at > $2)
AND ($4::uuid IS NULL OR (m.created_at,m.id)<(SELECT created_at,id FROM conversation_messages WHERE id=$4 AND conversation_id=c.id))
AND ($5::uuid IS NULL OR (m.created_at,m.id)>(SELECT created_at,id FROM conversation_messages WHERE id=$5 AND conversation_id=c.id))
ORDER BY CASE WHEN $5::uuid IS NOT NULL THEN m.created_at END,
 CASE WHEN $5::uuid IS NOT NULL THEN m.id END, m.created_at DESC,m.id DESC LIMIT $3`
