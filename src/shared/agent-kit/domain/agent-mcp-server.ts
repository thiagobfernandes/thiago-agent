export enum AgentMcpServerEnum {
  TBFERNANDES = 'tbfernandes',
  ARXIV = 'arxiv',
  CONTEXT7 = 'context7',
  FORGEJO = 'forgejo',
  POSTGRES = 'postgres',
}

// Sem `tools`, o agente pode usar todas as ferramentas do servidor.
export type AgentMcpServerAccessType = {
  server: AgentMcpServerEnum
  tools?: readonly string[]
}

// Ferramentas do Context7 que só consultam documentação. 'get-library-docs' é o nome antigo de 'query-docs', mantido por compatibilidade.
export const CONTEXT7_DOCS_TOOLS = ['resolve-library-id', 'query-docs', 'get-library-docs'] as const

// Busca e leitura de metadados; o download grava em disco e fica só com o Learning Path Architect.
export const ARXIV_SEARCH_TOOLS = ['search_papers', 'get_abstract', 'citation_graph'] as const

// Sem criar, editar, aprovar nem fazer merge: escrever no Forgejo é visível para outras pessoas e não há aprovação humana no meio da task.
export const FORGEJO_READ_TOOLS = [
  'get_repo',
  'get_repo_tree',
  'get_file_content',
  'list_repo_contents',
  'list_repo_commits',
  'list_branches',
  'search_issues',
  'list_repo_issues',
  'get_issue_by_index',
  'list_issue_comments',
  'list_repo_pull_requests',
  'get_pull_request_by_index',
  'get_pull_request_diff',
  'list_pull_request_files',
  'list_pull_reviews',
  'list_pull_review_comments',
  'get_commit_statuses',
] as const

// O servidor sobe com --access-mode=restricted (só leitura); os analisadores de índice ficam de fora porque exigem extensão no banco.
export const POSTGRES_READ_TOOLS = [
  'list_schemas',
  'list_objects',
  'get_object_details',
  'explain_query',
  'execute_sql',
  'get_top_queries',
  'analyze_db_health',
] as const

// Só lê e avança o que já existe: criar a trilha na conta é trabalho do Learning Path Architect.
export const TBFERNANDES_PROGRESS_TOOLS = [
  'list_goals',
  'list_studies',
  'list_milestones',
  'list_materials',
  'update_study',
  'update_milestone',
  'update_material',
] as const

// Sem exclusões nem finanças: ao adaptar um roadmap o agente pausa ou conclui, nunca apaga.
export const TBFERNANDES_TOOLS = [
  'list_goals',
  'create_goal',
  'list_milestones',
  'create_milestone',
  'update_milestone',
  'list_studies',
  'create_study',
  'update_study',
  'list_materials',
  'create_material',
  'update_material',
  'list_tasks',
  'get_task',
  'create_task',
  'update_task',
  'change_task_status',
  'list_projects',
  'list_sprints',
  'list_notes',
  'get_note',
  'create_note',
  'update_note',
  'append_to_note',
] as const
