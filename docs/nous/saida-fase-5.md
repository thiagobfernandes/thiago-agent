# NOUS · Saída da fase 5 (RM-020 a RM-023): reduzir custo e retrabalho sem perder qualidade

Branch `feat/roadmap-evolucao` (PR #8, rascunho, sobre o PR #7).

- Tudo foi validado offline, com dados sintéticos.
- O SQL do relatório rodou num Postgres 16 descartável.
- Nada foi ativado. O relatório não rodou no banco real e o eval pago não foi rodado.

**Resumo honesto:** a fase entrega as ferramentas para medir e as mudanças de roteamento e de verificação. **Não há economia observada**, porque não houve execução real depois das mudanças. A hipótese da auditoria (redução de 15% a 25%) continua sem teste. Uma das mudanças (RM-021) deve **aumentar** o custo por execução do Developer em planos simples, em troca de menos retrabalho. Isso precisa ser medido, não presumido.

## 1. Testes offline

| Item | Saída da fase 4 | Agora |
|---|---|---|
| `npx vitest run` | 887 passam, 16 pulados, 2 pendentes | **942 passam**, 23 pulados (integração sem `TEST_DATABASE_URL`), 1 pendente |
| Cenários (`test/scenarios`) | 106 atendidos, 2 pendentes | **112 atendidos, 0 falhas**, 1 pendente (C08, fase 7) |
| `tsc`, `lint`, `build`, `skills:check` | ok, 6 skills | ok (0 avisos), **8 skills** |
| Integração com Postgres descartável | memória (6/6) | relatório de custo (7/7, inclui skills abertas) |

## 2. Antes e depois

"Antes" é o código no começo de cada tarefa (commit `440deb7` para o roteamento e o início da RM-022 para o contexto). "Depois" é o `dbd7828`.

| Medida | Antes | Depois | Amostra | Como foi medido |
|---|---|---|---|---|
| Modelo do Developer em plano de complexidade baixa | econômico (`haiku`) | principal | regra, 1 caso por combinação | `model-policy.spec.ts` |
| Modelo do Supervisor/Reviewer em projeto profissional com efeito externo | apoio (`sonnet`) | principal (risco separado da complexidade) | idem | idem |
| Modelo do Supervisor/Reviewer no caso comum | apoio | apoio (sem mudança) | idem | idem |
| Contexto fixo do Developer (caracteres) | 28.703 | 29.477 (+2,7%) | 1 medição por agente | `agent-context.footprint.spec.ts` |
| Contexto fixo do Supervisor | 13.690 | 14.027 (+2,5%) | idem | idem |
| Contexto fixo do Reviewer | 28.682 | 29.037 (+1,2%) | idem | idem |
| Contexto fixo do Finalizer | 10.661 | 10.796 (+1,3%) | idem | idem |
| Contexto fixo dos demais agentes | — | sem mudança | idem | idem |
| Saída de comando devolvida ao modelo no Codex | até 1 MiB, sem código de saída | até 30 mil caracteres (começo e fim), com código de saída | unidade | `command-output.formatter.spec.ts` |
| Chamadas de agente numa divergência de revisão que persiste (C09) | até 3 Developer + 3 Reviewer + Finalizer = 7, e a pendência fica aberta | 2 Developer + 2 Reviewer = 4, e uma pergunta objetiva ao responsável | 1 cenário sintético | contagem nos agentes falsos |
| Entrega com teste não executado ou verificação ausente | mensagem final sem aviso | aviso "não totalmente validada" anexado pelo backend | 3 cenários sintéticos | C09 |
| Custo por entrega, taxa de conclusão, regressões | não medido | **não medido** | 0 execuções reais | precisa do relatório no banco real |
| Tokens reais por tipo de tarefa | não medido | **não medido** | 0 | idem |

O contexto fixo **cresceu** um pouco. As instruções novas (leituras do Supervisor, verificação, resposta à revisão) custam de 135 a 774 caracteres por agente. As duas skills novas (~10 mil caracteres) só entram quando o Developer as abre. A economia esperada vem de o Developer reler menos arquivos e de cortar rodadas inúteis de revisão. As duas coisas dependem do comportamento do modelo e só aparecem em execuções reais.

## 3. Perfil de tarefas para a comparação real

Compare só tarefas parecidas, em janelas iguais (`medicao-custo.md`):

| Perfil | O que olhar | Mudança que afeta |
|---|---|---|
| Código, plano de complexidade baixa | custo do Developer por job, retornos do Reviewer, regressões | RM-021 (Developer no principal) |
| Código, complexidade média e alta | tokens de entrada do Developer, turnos, retornos | RM-022 (leituras do Supervisor) |
| Projeto profissional com efeito externo | custo do Supervisor e do Reviewer | RM-021 (risco) |
| Qualquer código com revisão reprovada | rodadas, perguntas ao responsável, pendências finais | RM-023 |
| Pesquisa e envio de texto | não deve mudar | controle |

## 4. Limitações

- **Nenhum número real.** Os "antes" e "depois" acima são regras, tamanhos de texto e contagens com agentes falsos. Eles mostram a direção da mudança, não o efeito em custo.
- **Amostra mínima sugerida:** 10 jobs de código por perfil e por janela. Abaixo disso, registre só a observação.
- **Verificação declarada.** O backend confia no relatório do Developer. O Reviewer reconfere, mas o backend não cruza o relatório com os comandos rodados de fato (ver decisões da RM-023).
- **Custo do Codex é desconhecido.** O relatório o separa, e com muitas execuções no Codex o total conhecido subestima o gasto.
- **Contexto medido em caracteres**, não em tokens do modelo (estimativa ÷ 4).

## 5. Como medir (dono, com o banco real)

1. Janela de antes, sem as mudanças em produção: `npm run costs:report -- --from=AAAA-MM-DD --to=AAAA-MM-DD > antes.json`
2. Ative a branch (depois da revisão) e espere uma janela da mesma duração.
3. Rode de novo para `depois.json` e compare por perfil, seguindo a seção 3. Olhe também `skills`, para confirmar que o Developer abriu `receiving-code-review` quando houve revisão.
4. Registre o resultado em `decisoes.md`, mesmo se a economia for nula ou negativa.

## 6. Ativação e reversão

| Passo | Como |
|---|---|
| Banco | Nenhuma tabela nova na fase 5. O relatório só lê `agent_executions`, `agent_execution_events`, `tasks`, `project_tasks`, `plan_revisions` e `conversation_messages`. |
| Roteamento | `AGENT_MODEL_POLICY=complexity` (padrão). Para voltar ao modelo principal em tudo: `AGENT_MODEL_POLICY=principal`. O Developer por complexidade (experimento) fica desligado: `AGENT_DEVELOPER_MODEL_BY_COMPLEXITY=false`. |
| Verificação e revisão | Sem chave. Os campos novos do relatório são opcionais. Execuções antigas no diário continuam válidas e saem como "não totalmente validadas" se alteraram arquivos. |
| Reverter | Reverter os commits da RM-021 a RM-023. Não há dado a migrar. |

**Pronto para revisão local; não pronto para ativação** sem a janela de antes medida no banco real.
