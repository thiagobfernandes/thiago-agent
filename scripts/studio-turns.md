# Correlação de respostas do Studio

Antes de atualizar o Core e os workers, aplicar no banco do Core, por operação autorizada, primeiro `scripts/studio-activity.sql` e depois `scripts/studio-turns.sql`. Ambos são aditivos. Conferir antes a janela de bloqueio de ALTER TABLE e CREATE INDEX. Não é preciso atualizar mensagens antigas. Publicar o portal depois dos workers.

A pergunta e seu vínculo são salvos em uma transação. Na transação da resposta, o evento recebe o UUID da demanda resolvida pelo Atlas. A consulta liga o UUID da resposta ao evento do mesmo canal e solicitante, resolve a raiz e seus filhos do mesmo projeto e lê os IDs de execução em execution_task_ids. Uma resposta sem associação confirmada continua sem atalho. A relação acompanha o estado atual da demanda, inclusive após revisão. Não concede aprovação. A coluna pode ficar nula em rodadas antigas ou sem demanda.

A retomada do detalhe usa studio_actions.seq. O bloqueio transacional por execução ordena a atribuição de sequência entre os produtores do Core. Uma chave de fase repetida não grava outra linha. O lote de limpeza ocorre nas escritas. Se for necessária remoção física após 24 horas mesmo sem escritas, programar limpeza operacional independente e considerar backups.

Para reverter, restaurar primeiro o portal, depois Core e workers. Conservar a coluna e os índices para evitar perder vínculos. O laboratório descartável e os comandos de reprodução estão em nous-studio/docs/validacao-nous.
