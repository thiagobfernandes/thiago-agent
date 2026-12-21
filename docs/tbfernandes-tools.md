# Contratos MCP do tbfernandes

Inventário local via tools/list com o registro original e transporte em memória. O sufixo ? indica campo opcional. Nenhuma operação de dados foi solicitada.

| Ferramenta | Entradas |
|---|---|
| list_notes | q?, tag?, page?, size? |
| get_note | id |
| create_note | title, body?, tags?, projectIds?, taskIds? |
| update_note | id, title?, body?, tags? |
| append_to_note | id, text, withDateHeading?, addTags? |
| delete_note | id |
| list_snippets | q?, language?, tag? |
| get_snippet | id |
| create_snippet | title, language, code, explanation?, sourceUrl?, tags?, projectIds?, taskIds? |
| update_snippet | id, title?, language?, code?, explanation?, sourceUrl?, tags?, projectIds?, taskIds? |
| list_studies | — |
| create_study | name, description?, status?, goalId?, startDate?, dueDate?, nextActivity? |
| update_study | id, name?, description?, status?, goalId?, startDate?, dueDate?, nextActivity? |
| list_materials | studyId? |
| create_material | title, type, studyId?, url?, status?, notes? |
| update_material | id, title?, type?, studyId?, url?, status?, notes? |
| list_goals | — |
| create_goal | name, area, desiredResult, description?, status?, priority?, currentState?, doneCriteria?, dueDate?, parentId?, indicator? |
| list_milestones | goalId? |
| create_milestone | goalId, title, dueDate?, done? |
| update_milestone | id, goalId, title?, dueDate?, done? |
| list_tasks | projectId?, sprintId?, status?, dueFrom?, dueTo?, overdue? |
| get_task | id |
| create_task | title, description?, status?, priority?, tag?, startDate?, dueDate?, doneCriteria?, checklistItems?, projectId?, sprintId?, goalId? |
| update_task | id, title?, description?, status?, priority?, tag?, startDate?, dueDate?, doneCriteria?, checklistItems?, projectId?, sprintId?, goalId? |
| change_task_status | id, status |
| delete_task | id |
| list_projects | companyId? |
| list_sprints | projectId? |
| list_finance_entries | month?, scope? |
| create_finance_entries | entries |
| update_finance_entry | id, description?, category?, amount?, date?, kind?, scope?, recurring? |
| delete_finance_entries | ids |

## Decisões de acesso para os 33 contratos

| Grupo | Quantidade | Uso no NOUS |
|---|---:|---|
| Projetos e sprints | 2 | O resolver usa list_projects. Atlas e Supervisor consultam list_sprints com o ID vinculado. Não há contrato de escrita de sprint. |
| Tarefas | 6 | Atlas, Supervisor e Reviewer consultam list_tasks. O outbox pode criar e alterar o status da tarefa estratégica. get_task e update_task ficam na trilha de estudos. delete_task fica bloqueado. |
| Metas e marcos | 5 | Atlas consulta metas e marcos vinculados para planejamento e relatórios. A trilha de estudos pode criar metas e marcos e atualizar marcos. O guia de estudos consulta ambos e pode atualizar marcos. |
| Estudos e materiais | 6 | A trilha pode consultar, criar e atualizar. O guia consulta e atualiza o progresso. |
| Notas | 6 | A trilha pode listar, obter, criar, atualizar e acrescentar notas. Exclusão fica bloqueada. |
| Snippets | 4 | Sem concessão. A API de leitura não comprova isolamento por projeto. |
| Finanças | 4 | Sem concessão para estes agentes. |

A trilha preserva seu acesso anterior a projetos, sprints e tarefas de estudo, exceto exclusões. Esse fluxo pessoal fica separado do grafo de projeto. As consultas de projeto usam parâmetros vinculados pelo servidor, filtram identificadores e devolvem até 50 itens por chamada. Um relatório pode combinar as leituras com prazos, transições e custos locais. O MCP não oferece um relatório gerencial pronto. A disponibilidade do contrato foi conferida no registro local. A disponibilidade dos dados remotos continua pendente.
