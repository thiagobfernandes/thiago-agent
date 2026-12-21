---
name: new-agent
description: Cria um agente de IA (supervisor, developer, reviewer, documentation, finalizer ou outro) em src/modules/agents/<nome> usando o BaseAgent do agent-kit sobre o Claude Agent SDK - tipos, definição (prompt, ferramentas, schema de saída) e classe do agente. Use ao criar ou alterar qualquer agente.
---

# Novo agente

Leia antes: `.claude/rules/06-agents-and-workflows.md`. Base: `src/shared/agent-kit/`.

## Passos

1. Pasta `src/modules/agents/<nome>/` com 3 arquivos: `<nome>.types.ts`, `<nome>.definition.ts`, `<nome>.agent.ts`.
2. Se ainda não existir, crie `src/modules/agents/agents.module.ts` (importa `AgentKitModule`, `providers`/`exports` = array `agents`) e `src/modules/agents/index.ts`.
3. Adicione o agente ao array `agents` e exporte a classe + tipos no `index.ts`.
4. Teste: `buildPrompt` e mapeamento com `AgentRuntimePort` falso (modelo nunca é chamado em teste).

## Decisões obrigatórias na definição

| Campo | Regra |
|---|---|
| `role` | `AgentRoleEnum` do papel; obrigatório (vai para `agent_executions.agent_role`). |
| `allowedTools` | Menor privilégio: `AgentToolPresets.READ_ONLY` por padrão; `CODE_WRITE` só se altera arquivos; `NONE` se só redige texto. Bash só com `allowCommand('npm test:*')`. |
| `customTools` | Opcional. `defineAgentTool({ name, description, input: { campo: z.string() }, handle })`; `handle` recebe o input já tipado. |
| `knowledge` | Opcional. Ids da biblioteca `knowledge/` (ex: `'global/security'`). Só os necessários; não repita o conteúdo deles no `systemPrompt`. |
| `confinedTo` | Opcional. Prende o agente a uma pasta do projeto, mesmo com acesso total (ver regra 06). |
| `permissionMode` | `AgentPermissionModeEnum.DONT_ASK` (sem humano no loop). |
| `maxTurns` | Sempre definido: ~1 para redação, 15–25 para análise, até ~60 para implementação. |
| `outputSchema` | Obrigatório quando código consome a saída: schema Zod. O tipo de saída é inferido (`AgentOutputType`) e a resposta é validada no runtime. |
| `systemPrompt` | Papel, tarefa, o que não fazer, critério de término. Array de linhas + `.join('\n')`. Texto do usuário nunca entra aqui. |
| `model` | Omitir (usa `ANTHROPIC_MODEL`). Só informe se o agente precisa de outro modelo. |

## Templates

```typescript
// reviewer.definition.ts
import { z } from 'zod'
import { defineAgent } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { AgentPermissionModeEnum } from '../../../shared/agent-kit/domain/agent-permission-mode.enum.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import { AgentToolPresets, allowCommand } from '../../../shared/agent-kit/domain/agent-tool.js'

const ReviewVerdictSchema = z.object({
  approved: z.boolean(),
  issues: z.array(z.object({ file: z.string(), detail: z.string() })),
})

export const ReviewerDefinition = defineAgent({
  name: 'reviewer',
  role: AgentRoleEnum.REVIEWER,
  allowedTools: [...AgentToolPresets.READ_ONLY, allowCommand('npm test:*')],
  permissionMode: AgentPermissionModeEnum.DONT_ASK,
  maxTurns: 25,
  outputSchema: ReviewVerdictSchema,
  systemPrompt: [
    'Você é o Reviewer Agent. Revise as alterações feitas pelo Developer Agent no workspace.',
    'Verifique critérios de aceite, bugs, segurança e aderência às regras em .claude/rules.',
    'Aprove apenas se tudo estiver atendido; caso contrário, liste pendências objetivas.',
    'Não altere arquivos.',
  ].join('\n'),
})
```

```typescript
// reviewer.types.ts
import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { ReviewerDefinition } from './reviewer.definition.js'

export type ReviewerInputType = { request: string; developerSummary: string; changedFiles: string[] }
export type ReviewVerdictType = AgentOutputType<typeof ReviewerDefinition>
```

```typescript
// reviewer.agent.ts
import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { ReviewerDefinition } from './reviewer.definition.js'
import { ReviewerInputType, ReviewVerdictType } from './reviewer.types.js'

@Injectable()
export class ReviewerAgent extends BaseAgent<ReviewerInputType, ReviewVerdictType> {
  protected readonly definition = ReviewerDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected buildPrompt(reviewerInput: ReviewerInputType): string {
    return [
      `Solicitação:\n${reviewerInput.request}`,
      `Resumo do Developer:\n${reviewerInput.developerSummary}`,
      `Arquivos alterados:\n- ${reviewerInput.changedFiles.join('\n- ')}`,
    ].join('\n\n')
  }
}
```

Ferramenta customizada que precisa de um caso de uso: declare a definição como propriedade da classe do agente para usar o que foi injetado:

```typescript
protected readonly definition = defineAgent({
  ...SupervisorDefinition,
  customTools: [
    defineAgentTool({
      name: 'find_task',
      description: 'Busca status e histórico de uma task pelo id',
      input: { taskId: z.string().uuid() },
      handle: async ({ taskId }) => this.findTaskUseCase.execute(taskId),
    }),
  ],
})
```

Telemetria é automática: o runtime registra cada execução (tokens, custo, duração, sessão) sem código no agente.

O construtor explícito é necessário: sem ele o Nest não emite metadata de injeção para a subclasse.
