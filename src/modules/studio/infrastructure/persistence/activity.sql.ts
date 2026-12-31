export const ACTIVITY_SQL = `WITH recent AS (
 SELECT id,agent_role,agent_id,task_id,status,model,provider,started_at,duration_ms FROM agent_executions
 WHERE ($1::uuid IS NULL OR id=$1)
 ORDER BY (status='RUNNING') DESC,started_at DESC,id LIMIT 30
), runs AS (
 SELECT a.id,a.agent_role AS "agentRole",a.agent_id AS "agentId",a.task_id AS "executionTaskId",
 a.status,a.model,a.provider,a.started_at AS "startedAt",a.duration_ms AS "durationMs",
 t.code AS "taskCode", t.slug AS project
 FROM recent a
 LEFT JOIN LATERAL (SELECT pt.code,p.slug FROM project_tasks pt JOIN projects p ON p.id=pt.project_id
 WHERE pt.execution_task_ids ? a.task_id::text ORDER BY pt.id LIMIT 1) t ON true
 WHERE ($2::text IS NULL OR t.slug=$2)

)
SELECT runs.*,coalesce(actions.items,'[]') AS actions FROM runs
LEFT JOIN LATERAL (SELECT json_agg(item ORDER BY item.seq::bigint) AS items FROM (
 SELECT seq::text AS seq,call_key AS call,phase,details,created_at AS at FROM studio_actions
 WHERE execution_id=runs.id AND created_at>now()-interval '1 day' AND ($3::bigint IS NULL OR seq>$3)
 ORDER BY CASE WHEN $3::bigint IS NOT NULL THEN studio_actions.seq END,studio_actions.seq DESC LIMIT (CASE WHEN $1::uuid IS NULL THEN 1 ELSE 51 END)
) item) actions ON true ORDER BY (runs.status='RUNNING') DESC,runs."startedAt" DESC,runs.id`
