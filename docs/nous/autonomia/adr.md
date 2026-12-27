# Decisões de arquitetura

**ADR-1. Decisão humana em tabela própria.** O histórico da conversa não garante vínculo nem uso único. Custo: mais uma tabela.

**ADR-2. Condição calculada, não gravada.** Um status a mais em `tasks` poderia divergir da realidade, que foi o problema da NOUS-045. Custo: consulta um pouco mais cara.

**ADR-3. Vigia em Postgres e BullMQ, sem motor de workflow.** O journal, a outbox e a fila já cobrem durabilidade; faltava reconciliar. Temporal ou similar traria infraestrutura sem necessidade demonstrada.

**ADR-4. O vigia não interrompe agente sem avanço.** Comando longo é indistinguível de agente preso com os sinais atuais. Matar perderia trabalho.

**ADR-5. Argos híbrido, regras antes do modelo.** As falhas provadas eram contradição com o registro, que regra resolve sem custo. Comparação em [12](12-provedores-ia.md).

**ADR-6. Argos sem ferramentas e fora do ciclo da tarefa.** Um revisor que investiga sozinho precisaria de permissões. Ele recebe a evidência pronta e, na entrega, só avisa.

**ADR-7. Consulta operacional sem modelo.** Mais rápida, sem custo e sem risco de resposta inventada.
