const TOKEN_COLUMNS = ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens'] as const

// O SDK informa custo e tokens acumulados quando a sessão é retomada (o primeiro resultado já traz as rodadas
// anteriores). Somar a execução retomada contaria a sessão duas vezes: vale só a diferença para a execução anterior.
function buildSessionDelta(column: string): string {
  return `CASE WHEN a.metadata->>'resumed' = 'true'
    THEN greatest(a.${column} - lag(a.${column}) OVER (PARTITION BY a.session_id ORDER BY a.started_at), 0)
    ELSE a.${column} END`
}

// Custo desconhecido fica separado de custo zero: execução ainda aberta ou interrompida sem métricas, runtime que não
// informa USD (Codex grava costAvailable=false) e sessão retomada sem a execução anterior para descontar.
const COST_KNOWN = `(a.status <> 'RUNNING' AND a.duration_ms IS NOT NULL AND coalesce(a.metadata->>'costAvailable', 'true') <> 'false'
    AND (a.metadata->>'resumed' IS DISTINCT FROM 'true' OR lag(a.id) OVER (PARTITION BY a.session_id ORDER BY a.started_at) IS NOT NULL))`

// Uma linha por execução de agente na janela [from, to). Eventos (novas tentativas da API) são agregados antes do
// JOIN, e cada job pertence a uma única demanda, para nenhum custo ser multiplicado.
export const EXECUTION_SAMPLE_CTE = `
execution_base AS (
  SELECT a.id, a.task_id, a.agent_id, a.agent_role::text AS agent_role, a.model, a.status::text AS status, a.started_at,
    a.duration_ms, a.turns, (a.metadata->>'maxTurns')::int AS max_turns, a.metadata->>'resultSubtype' AS result_subtype,
    a.error_message, ${COST_KNOWN} AS cost_known,
    ${buildSessionDelta('estimated_cost_usd')} AS cost_usd,
    ${TOKEN_COLUMNS.map((column) => `${buildSessionDelta(column)} AS ${column}`).join(',\n    ')}
  FROM agent_executions a
  WHERE a.started_at < $2
),
execution_retries AS (
  SELECT e.execution_id, count(*)::int AS api_retries
  FROM agent_execution_events e JOIN execution_base b ON b.id = e.execution_id
  WHERE e.event_type = 'API_RETRY' AND b.started_at >= $1
  GROUP BY e.execution_id
),
job_demand AS (
  SELECT DISTINCT ON (job.job_id) job.job_id, pt.demand_id, pt.project_id
  FROM project_tasks pt CROSS JOIN LATERAL jsonb_array_elements_text(pt.execution_task_ids) AS job(job_id)
  ORDER BY job.job_id, pt.created_at
),
execution_sample AS (
  SELECT b.*, CASE WHEN b.cost_known THEN b.cost_usd END AS known_cost_usd, coalesce(r.api_retries, 0) AS api_retries,
    jd.demand_id, jd.project_id,
    row_number() OVER (PARTITION BY b.task_id, b.agent_id ORDER BY b.started_at)::int AS round,
    lag(b.agent_role) OVER (PARTITION BY b.task_id ORDER BY b.started_at) AS previous_role,
    (b.task_id IS NULL) AS conversational
  FROM execution_base b
  LEFT JOIN execution_retries r ON r.execution_id = b.id
  LEFT JOIN job_demand jd ON jd.job_id = b.task_id::text
  WHERE b.started_at >= $1
)`

export const TOTALS_SQL = `WITH ${EXECUTION_SAMPLE_CTE}
SELECT conversational, count(*)::int AS executions, coalesce(sum(known_cost_usd), 0)::float AS known_cost_usd,
  count(*) FILTER (WHERE NOT cost_known)::int AS unknown_cost_executions,
  coalesce(sum(input_tokens), 0)::bigint AS input_tokens, coalesce(sum(output_tokens), 0)::bigint AS output_tokens,
  coalesce(sum(cache_read_input_tokens), 0)::bigint AS cache_read_input_tokens,
  coalesce(sum(cache_creation_input_tokens), 0)::bigint AS cache_creation_input_tokens,
  count(*) FILTER (WHERE status = 'FAILED')::int AS failed, sum(api_retries)::int AS api_retries
FROM execution_sample GROUP BY conversational ORDER BY conversational`

export const JOBS_SQL = `WITH ${EXECUTION_SAMPLE_CTE},
job_costs AS (
  SELECT task_id, demand_id, project_id, count(*)::int AS executions, coalesce(sum(known_cost_usd), 0)::float AS known_cost_usd,
    count(*) FILTER (WHERE NOT cost_known)::int AS unknown_cost_executions,
    coalesce(sum(input_tokens + output_tokens + cache_read_input_tokens + cache_creation_input_tokens), 0)::bigint AS total_tokens,
    count(*) FILTER (WHERE agent_role = 'developer')::int AS developer_rounds,
    count(*) FILTER (WHERE agent_role = 'reviewer')::int AS reviewer_rounds,
    -- Retorno do Reviewer = Developer que roda logo depois de uma revisão. Nova tentativa depois de falha não conta.
    count(*) FILTER (WHERE agent_role = 'developer' AND previous_role = 'reviewer')::int AS reviewer_returns,
    count(*) FILTER (WHERE status = 'FAILED')::int AS failed_executions,
    count(*) FILTER (WHERE error_message = 'error_max_budget_usd' OR result_subtype = 'error_max_budget_usd')::int AS budget_stops,
    sum(api_retries)::int AS api_retries
  FROM execution_sample WHERE NOT conversational GROUP BY task_id, demand_id, project_id
)
SELECT jc.task_id AS job_id, jc.demand_id, root.code AS demand_code, revision.revision, t.status::text AS job_status,
  t.review_approved, jc.executions, jc.known_cost_usd, jc.unknown_cost_executions, jc.total_tokens, jc.developer_rounds,
  jc.reviewer_returns, jc.reviewer_rounds, jc.failed_executions, jc.budget_stops, jc.api_retries,
  (extract(epoch FROM t.finished_at - t.started_at) * 1000)::bigint AS duration_ms
FROM job_costs jc
LEFT JOIN tasks t ON t.id = jc.task_id
LEFT JOIN project_tasks root ON root.id = jc.demand_id
LEFT JOIN LATERAL (
  SELECT pr.revision FROM plan_revisions pr
  WHERE pr.demand_id = jc.demand_id AND pr.approved_at IS NOT NULL AND pr.approved_at <= coalesce(t.created_at, now())
  ORDER BY pr.revision DESC LIMIT 1
) revision ON true
ORDER BY jc.known_cost_usd DESC, jc.task_id`

export const AGENTS_SQL = `WITH ${EXECUTION_SAMPLE_CTE}
SELECT agent_id, coalesce(model, '?') AS model, conversational, count(*)::int AS executions,
  coalesce(sum(known_cost_usd), 0)::float AS known_cost_usd, count(*) FILTER (WHERE NOT cost_known)::int AS unknown_cost_executions,
  count(*) FILTER (WHERE status = 'FAILED')::int AS failed,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS duration_p50_ms,
  percentile_cont(0.9) WITHIN GROUP (ORDER BY duration_ms) AS duration_p90_ms,
  percentile_cont(0.9) WITHIN GROUP (ORDER BY turns) AS turns_p90, max(round)::int AS max_round,
  ${TOKEN_COLUMNS.map((column) => `coalesce(sum(${column}), 0)::bigint AS ${column}`).join(', ')}
FROM execution_sample GROUP BY agent_id, coalesce(model, '?'), conversational ORDER BY known_cost_usd DESC, agent_id`

// O SDK para em maxTurns chamadas e informa num_turns = maxTurns + 1 no corte (conferido com API falsa,
// scripts/sdk-max-turns-check.mjs). Acima disso, a execução não respeitou o limite gravado nela.
export const TURN_LIMIT_SQL = `WITH ${EXECUTION_SAMPLE_CTE}
SELECT agent_id, max_turns, count(*)::int AS executions,
  count(*) FILTER (WHERE result_subtype = 'error_max_turns' OR error_message = 'error_max_turns')::int AS limit_reached,
  count(*) FILTER (WHERE turns > max_turns + 1)::int AS over_limit,
  max(turns)::int AS max_turns_observed, percentile_cont(0.9) WITHIN GROUP (ORDER BY turns) AS turns_p90
FROM execution_sample WHERE turns IS NOT NULL GROUP BY agent_id, max_turns ORDER BY agent_id, max_turns`

export const JOB_DURATION_SQL = `WITH ${EXECUTION_SAMPLE_CTE},
jobs AS (SELECT DISTINCT task_id FROM execution_sample WHERE NOT conversational)
SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM t.finished_at - t.started_at) * 1000) AS p50_ms,
  percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM t.finished_at - t.started_at) * 1000) AS p90_ms
FROM jobs j JOIN tasks t ON t.id = j.task_id WHERE t.finished_at IS NOT NULL AND t.started_at IS NOT NULL`

// Prova de uso das skills sob demanda: quantas execuções de cada agente abriram cada skill (evento de ferramenta Skill).
export const SKILLS_SQL = `WITH ${EXECUTION_SAMPLE_CTE},
agent_executions_count AS (SELECT agent_id, count(*)::int AS executions FROM execution_sample GROUP BY agent_id)
SELECT s.agent_id, e.metadata->>'skillName' AS skill_name, count(DISTINCT s.id)::int AS executions_opening, c.executions
FROM execution_sample s
JOIN agent_execution_events e ON e.execution_id = s.id AND e.event_type = 'TOOL_REQUESTED' AND e.metadata->>'skillName' IS NOT NULL
JOIN agent_executions_count c ON c.agent_id = s.agent_id
GROUP BY s.agent_id, e.metadata->>'skillName', c.executions ORDER BY s.agent_id, skill_name`

// Tamanho do que cada ferramenta devolveu ao modelo, somado pelo medidor (metadata.toolOutput). Tokens estimados (~4 bytes),
// nunca contagem real: a conta real é a de tokens da execução. Execução sem medidor fica de fora.
export const TOOL_OUTPUT_SQL = `WITH ${EXECUTION_SAMPLE_CTE}
SELECT s.agent_id, tool.key AS tool_name, count(DISTINCT s.id)::int AS executions,
  sum((tool.value->>'calls')::bigint)::bigint AS calls, sum((tool.value->>'bytes')::bigint)::bigint AS bytes,
  sum((tool.value->>'estimatedTokens')::bigint)::bigint AS estimated_tokens
FROM execution_sample s
JOIN agent_executions a ON a.id = s.id
CROSS JOIN LATERAL jsonb_each(a.metadata->'toolOutput'->'byTool') AS tool
WHERE jsonb_typeof(a.metadata->'toolOutput'->'byTool') = 'object'
GROUP BY s.agent_id, tool.key ORDER BY estimated_tokens DESC, s.agent_id, tool.key LIMIT 10`

// O que os hooks de economia evitaram (modo on) ou teriam evitado (modo observe), por modo, para comparar antes de ligar.
export const TOKEN_SAVINGS_SQL = `WITH ${EXECUTION_SAMPLE_CTE}
SELECT a.metadata->'toolOutput'->'bashTrim'->>'mode' AS bash_trim_mode, a.metadata->'toolOutput'->'readGate'->>'mode' AS read_gate_mode,
  a.metadata->'toolOutput'->'repeatRead'->>'mode' AS repeat_read_mode, count(*)::int AS measured_executions,
  coalesce(sum((a.metadata->'toolOutput'->'bashTrim'->>'overLimit')::int), 0)::int AS bash_over_limit,
  coalesce(sum((a.metadata->'toolOutput'->'bashTrim'->>'estimatedTokensSaved')::bigint), 0)::bigint AS bash_estimated_tokens_saved,
  coalesce(sum((a.metadata->'toolOutput'->'readGate'->>'overLimit')::int), 0)::int AS reads_over_limit,
  coalesce(sum((a.metadata->'toolOutput'->'readGate'->>'denied')::int), 0)::int AS reads_denied,
  coalesce(sum((a.metadata->'toolOutput'->'reads'->>'repeated')::int), 0)::int AS repeated_reads,
  coalesce(sum((a.metadata->'toolOutput'->'repeatRead'->>'estimatedTokensSaved')::bigint), 0)::bigint AS repeat_estimated_tokens_saved,
  coalesce(sum((a.metadata->'toolOutput'->>'hookFailures')::int), 0)::int AS hook_failures
FROM execution_sample s JOIN agent_executions a ON a.id = s.id
WHERE a.metadata ? 'toolOutput'
GROUP BY 1, 2, 3 ORDER BY measured_executions DESC`

export const OWNER_MESSAGES_SQL = `SELECT count(*)::int AS messages FROM conversation_messages WHERE role = 'REQUESTER' AND created_at >= $1 AND created_at < $2`
