---
project: nexus-ops
document: roadmap
version: "0.1.0"
date: "2026-12-27"
status: proposed
canonical_path: docs/nexus-ops/roadmap.md
approval_source: NOUS
implementation_authorized_by_document: false
---

# Nexus Ops · Roadmap de implementação

**Versão 0.1.0 · 27 de dezembro de 2026 · Proposta para revisão de Thiago e do Atlas**

> **Decisão de projeto.** Manter um único arquivo para decidir o que construir, em que ordem e como demonstrar que ficou pronto. A versão que rege o desenvolvimento é a revisão deste caminho vinculada à aprovação do proprietário no NOUS. Esta minuta ainda não autoriza implementação.

O primeiro resultado no iPhone é abrir uma aula pelo Hoje, fazer uma anotação e retomar no ponto salvo. Em paralelo, o notebook passa a enviar métricas e o painel passa a consultar uma execução real do NOUS. O primeiro controle com efeito sobre o PC será alterar o volume de um aplicativo e conferir o valor na máquina.

| Escopo desta edição | Distribuição |
|---|---|
| 52 tarefas em 7 fases | 32 IDs preservados, 20 propostas novas. 47 tarefas no plano principal e 5 opções separadas. |
| Duas frentes | A · Operações no PC e NOUS. B · Hoje, PDFs e Vídeos. Os estudos locais independem do conector e do NOUS. |
| 12 cenários de aceite | Os testes detalhados usam IDs CT. A cobertura especificada ainda precisa de execução e evidência. |
| Execução | Nenhuma liberação de código, alteração de produção, contratação ou reinício decorre deste arquivo. |

[Como decidir](#governanca) · [Fases e pilotos](#fases) · [Índice de tarefas](#indice) · [Aceite](#aceite) · [Requisitos](#requisitos) · [Backlog detalhado](#backlog) · [Revisões](#revisoes)

<a id="governanca"></a>

## 1. Como James e os agentes usam este arquivo

### Qual registro resolve cada dúvida

| Pergunta | Referência responsável | Ação diante de divergência |
|---|---|---|
| O que está no escopo e qual é o aceite? | Este arquivo na revisão aprovada, com fase, ID, dependências e critérios. | Suspender apenas o item afetado. Registrar a diferença e propor alteração versionada. |
| O que uma regra significa e como o sistema foi projetado? | Especificação, regras, contratos, ADRs e matriz de requisitos associados à mesma revisão. | Conferir a fonte e o código. Registrar a incompatibilidade ou atualizar uma referência inválida. |
| Quem autorizou uma ação, para qual conta e versão? | Decisão registrada pelo fluxo oficial do NOUS, sujeita à política vigente. | Um texto no repositório, um anexo ou o status do cartão não concede permissão. |
| Quem está trabalhando e quanto gastou? | Eventos do executor, tentativa e medição do NOUS. O Trello espelha a demanda. | Sem evento recente, exibir “execução não confirmada”. Sem medição individual, não atribuir custo à tarefa. |
| O que efetivamente foi entregue? | Revisão do código, testes, resultados observados e aceite registrado. | Corrigir o estado pelo fluxo oficial. Uma etiqueta de concluído sozinha não comprova o resultado. |

### Um documento, duas formas de consulta

O caminho proposto no repositório **tbfernandes-software** é `docs/nexus-ops/roadmap.md`. A seção de fases atende E35 e o backlog por tarefa atende E36. O índice em `docs/nexus-ops/README.md` pode apontar para ambos os trechos. Se o Atlas exigir um arquivo de importação distinto, gerar uma representação derivada com referência à versão de origem, sem manter outra lista editável.

- **James** identifica a conta, o projeto, a revisão aprovada e o pedido do proprietário. Resolve o ID NX antes de delegar. Mensagens novas que ampliem a entrega viram propostas de revisão.
- **Atlas** confere a revisão, expande apenas as dependências do recorte escolhido e verifica o formato aceito pela versão instalada. Compara o resultado da leitura com os IDs, vínculos e critérios deste arquivo. Não inicia tarefas para testar a importação.
- **Agente executor** lê o cabeçalho, o bloco da tarefa e as fontes vinculadas. Confere pré-condições, permissões e critérios. Na conclusão, informa versão, ID NX, tarefa real, tentativa, revisão de código, testes, evidências e lacunas.
- **QA e Argos**, quando disponíveis, comparam a entrega com a revisão aprovada e os cenários aplicáveis. Uma revisão técnica pode recomendar aceite. A decisão reservada ao proprietário permanece com ele.

### Qual revisão seguir quando houver mais de uma

O caminho permanece fixo. A cópia no repositório pode estar em revisão. Para implementar, recuperar a revisão exata indicada na decisão vigente e comparar o ID, a versão e o escopo com a tarefa recebida. Se a versão do cartão estiver desatualizada, reconciliar pelo NOUS antes de executar. Uma autorização parcial vale somente para os IDs abrangidos. Dependência fora do recorte deve estar comprovadamente atendida ou ser objeto de outra autorização.

Para que o registro seja recuperável, incluir no pedido de execução e nos vínculos do cartão, quando permitido, os seguintes dados.

| Grupo | Dados mínimos |
|---|---|
| Origem | Conta, projeto, caminho do roadmap, versão, commit de referência e ID NX. |
| Delegação | ID real da demanda, aprovação aplicável, papel, capacidade, pré-requisitos e lacunas. |
| Resultado | Tentativa, evento mais recente, revisão da entrega, verificações com estado e evidência. |

Se houver pergunta humana, correlacionar conta, tarefa, tentativa, etapa e versão antes de solicitar resposta. Em caso de dúvida, verificar a execução em vez de iniciar outra. Se o fluxo não suportar o vínculo, registrar essa limitação de forma visível e manter a etapa pendente.

### Como aprovar e alterar

1. **Preparar.** A NXO-006 reconcilia este documento com os resultados de requisitos, arquitetura e testes. A NXO-001 verifica o conjunto e apresenta a versão candidata. Reaproveitar tarefas documentais e decisões já existentes. Não duplicá-las.
2. **Identificar.** Registrar no NOUS a versão proposta, referência Git imutável, projeto, conta, escopo selecionado, exclusões, limitações e condições. O identificador do commit pertence ao registro de aprovação externo ao arquivo, evitando referência circular.
3. **Aprovar.** O proprietário decide sobre a versão e o recorte pelo fluxo oficial do Atlas. Usar a instrução que o sistema emitir. A aprovação da documentação não habilita código. Na ausência de versão aprovada, o trabalho fica restrito ao planejamento autorizado.
4. **Executar.** Resolver cada chave por conta, projeto e ID NX. Conciliar demanda, cartão e execução existentes antes de criar qualquer item. Uma reimportação não gera cópia. Só iniciar uma tarefa incluída na aprovação, com pré-requisitos comprovados, capacidade disponível e cartão confirmado quando exigido.
5. **Revisar.** Novas funcionalidades, mudanças de aceite, dependências ou permissões pedem uma nova versão, análise de impacto e aprovação do delta pelo proprietário. A versão anterior governa o trabalho já autorizado até a troca explícita. Se houver conflito de segurança, interromper o efeito correspondente.
6. **Preservar o histórico.** Não reutilizar IDs removidos. Registrar itens substituídos e seus sucessores. Manter o registro de execução no NOUS. Não editar o roadmap para cada mudança de coluna no Trello. Correções editoriais devem ser identificadas sem ampliar a autorização registrada.

**Exemplo de decisão.** Se um cartão de ajuste de volume solicitar um terminal livre, o executor mantém o limite do catálogo aprovado. James registra a divergência, preserva a consulta funcional e encaminha qualquer proposta de alteração sem executar o comando.

### O que nunca fica implícito

Aprovar uma fase não concede acesso a outra conta, permissão de escrita no NOUS, credenciais administrativas, gasto com IA, upload de material pessoal, envio externo, push, PR, merge ou deploy. Cada efeito depende do escopo e da autorização correspondente. A ingestão profissional permanece desativada até a comprovação do isolamento e a decisão específica de habilitá-la. Não mudar a regra de acesso do James para concluir o planejamento.

<a id="fases"></a>

## 2. Fases, dependências e pilotos

Fases organizam a leitura. Só as dependências da ficha restringem a ordem técnica. Após NX-002, a equipe do iPhone pode trabalhar na NX-047 enquanto a equipe de integração confere o contrato da NX-003. A interface do piloto operacional reúne as duas entregas na NX-009. Tratar informações ausentes no inventário dos serviços externos como lacunas locais à integração. Para o uso pessoal, validar apenas o recorte local de NX-001 e NX-002. Uma indisponibilidade do NOUS não impede o piloto local.

| Fase | Tarefas | Resultado que o usuário verifica | Esforço proposto |
| --- | --- | --- | --- |
| [F0 · Base e limites](#f0) | 2 | Confirmar fontes e permissões de cada perfil. Aproveitar o diagnóstico documental já aceito. | 12–24 h |
| [F1 · iPhone e estudos locais](#f1) | 8 | Abrir uma aula pelo Hoje, anotar e retomar no aparelho, com o notebook desligado. | 76–152 h |
| [F2 · Consulta operacional](#f2) | 9 | Conferir uma métrica do PC e uma execução no telefone. Perder e restabelecer a sessão. | 120–240 h |
| [F3 · Controles e biblioteca](#f3) | 14 | Ajustar áudio, diagnosticar e organizar o painel. Ler e estudar em trilhas locais. | 156–312 h |
| [F4 · Incidentes e sincronização](#f4) | 10 | Investigar uma ocorrência autorizada. Sincronizar o acervo entre dispositivos da mesma conta e verificar isolamento entre contas. | 152–304 h |
| [F5 · Integração e recuperação](#f5) | 4 | Ensaiar a reversão dos controles. Entregar uma aula pessoal pelo WhatsApp e agendá-la uma única vez. | 56–112 h |
| [F6 · Opções fora do núcleo](#f6) | 5 | Selecionar individualmente por valor, custo e plataforma. Nenhum piloto depende desta fase. | 64–128 h |

### Primeiras demonstrações

Para cada entrega, verificar todo o conjunto da coluna central, incluindo tarefas já atendidas por evidências reaproveitadas. Os números de três dígitos nesta seção usam o prefixo NX-. Os itens em comum contam uma única vez.

| Entrega | Conjunto necessário, incluindo a entrega | Esforço do conjunto |
| --- | --- | --- |
| [NX-047](#nx-047) · Interface instalada ou aberta no iPhone | 001, 002, 047 | 20–40 h |
| [NX-048](#nx-048) · MP4, anotação e retomada pelo Hoje | 001, 002, 025, 026, 033, 034, 035, 036, 047, 048 | 88–176 h |
| [NX-009](#nx-009) · PC e NOUS em consulta | 001, 002, 003, 004, 005, 006, 007, 008, 009, 047 | 116–232 h |
| [NX-011](#nx-011) · Primeira alteração de volume | 001, 002, 003, 004, 005, 006, 007, 008, 009, 010, 011, 047 | 148–296 h |
| [NX-050](#nx-050) · Estudos locais com PDFs e trilhas | 001, 002, 025, 026, 027, 028, 029, 030, 033, 034, 035, 036, 039, 040, 047, 048, 050 | 164–328 h |
| [NX-045](#nx-045) · Aula enviada pelo WhatsApp | 001, 002, 025, 026, 027, 028, 029, 030, 033, 034, 035, 036, 039, 040, 041, 042, 043, 044, 045, 047, 049 | 244–488 h |
| [NX-024](#nx-024) · Recuperação e reversão operacional | 001, 002, 003, 004, 005, 006, 007, 008, 009, 010, 011, 012, 013, 014, 015, 016, 017, 018, 019, 020, 023, 024, 031, 032, 047, 051 | 324–648 h |

**Primeiro recorte recomendado.** O piloto de estudos e o de consulta ao PC compartilham NX-001, NX-002 e NX-047. Juntos abrangem 17 tarefas · 184–368 h. A leitura da atividade em NX-008 usa apenas dados de consulta autorizados. Se o contrato externo faltar, demonstrar a interface e a telemetria separadamente, registrar a lacuna e manter o aceite integrado pendente.

### Caminho crítico estimado

O cálculo usa o maior caminho ponderado por esforço em horas, com equipes independentes nas ramificações, sem tempo de espera por aprovações ou equipamentos. Mostra uma cadeia crítica possível. Outras tarefas paralelas da tabela anterior continuam obrigatórias para a mesma entrega.

| Marco | Cadeia de dependências | Esforço na cadeia |
| --- | --- | --- |
| MP4, anotação e retomada pelo Hoje | 001 → 002 → 047 → 033 → 034 → 035 → 036 → 048 | 76–152 h |
| PC e NOUS em consulta | 001 → 002 → 003 → 004 → 005 → 006 → 008 → 009 | 100–200 h |
| Primeira alteração de volume | 001 → 002 → 003 → 004 → 005 → 006 → 008 → 009 → 010 → 011 | 132–264 h |
| Aula enviada pelo WhatsApp | 001 → 002 → 047 → 033 → 034 → 035 → 036 → 039 → 040 → 043 → 049 → 044 → 045 | 164–328 h |
| Recuperação e reversão operacional | 001 → 002 → 003 → 004 → 005 → 006 → 008 → 009 → 010 → 013 → 015 → 017 → 019 → 020 → 023 → 024 | 204–408 h |

**Premissas.** Somas de estimativas iniciais de engenharia, sem medição no repositório. Pequena, 4–8 h. Média, 8–16 h. Grande, 16–32 h. Incluem implementação, testes e revisão quando aplicáveis. O plano principal soma 572–1144 h e o pacote opcional soma 64–128 h. Rodadas de teste prolongadas podem acrescentar tempo de calendário. Excluir espera externa, custos de modelos, infraestrutura e tempo já coberto por entregas equivalentes. Recalibrar por tarefa com o diagnóstico e as primeiras medições. Não converter esse total em promessa de prazo ou gasto.

**Custos condicionais.** Antes de ativar sincronização, registrar armazenamento, transferência, backup e recuperação para 10, 100 e 500 GB, com provedor, moeda, data e premissas. O custo previsto de IA no uso comum do player, leitor e monitoramento é zero por desenho. Validar pelo CA12. Estimar separadamente investigação assistida, transcrição e canais externos antes de habilitá-los.

<a id="indice"></a>

## 3. Índice de implementação

**Prioridades MoSCoW propostas.** M indica essencial ao recorte inicial ou ao primeiro controle. S identifica a sequência recomendada. C indica opção futura. W indica fora desta rodada, apenas análise. A prioridade não altera autorizações nem força tarefas de outra frente. O papel nomeado deverá ser associado ao agente realmente habilitado no NOUS. Na coluna de dependências, 047 significa NX-047.

### Índice F0 · Base e limites

| Tarefa | Entrega | Frente | Prioridade | Depende de |
| --- | --- | --- | --- | --- |
| [NX-001](#nx-001) | Inventariar os três ambientes | Base | M | — |
| [NX-002](#nx-002) | Fixar fronteiras e permissões | Base | M | 001 |

### Índice F1 · iPhone e estudos locais

| Tarefa | Entrega | Frente | Prioridade | Depende de |
| --- | --- | --- | --- | --- |
| [NX-047](#nx-047) | Abrir o Nexus Ops no iPhone | Base | M | 002 |
| [NX-025](#nx-025) | Agenda local | B | M | 002, 047 |
| [NX-026](#nx-026) | Progresso e filtros | B | M | 025 |
| [NX-033](#nx-033) | Importar uma aula no dispositivo | B | M | 047 |
| [NX-034](#nx-034) | Reproduzir e retomar por versão | B | M | 033 |
| [NX-035](#nx-035) | Anotar e saltar para um instante | B | M | 034 |
| [NX-036](#nx-036) | Abrir a aula pelo Hoje | B | M | 025, 026, 035 |
| [NX-048](#nx-048) | Homologar o primeiro piloto de estudos | B | M | 036 |

### Índice F2 · Consulta operacional

| Tarefa | Entrega | Frente | Prioridade | Depende de |
| --- | --- | --- | --- | --- |
| [NX-003](#nx-003) | Validar contrato sem efeitos | A | M | 002 |
| [NX-004](#nx-004) | Criar domínio e persistência | A | M | 002, 003 |
| [NX-005](#nx-005) | Parear e revogar o PC | A | M | 004 |
| [NX-006](#nx-006) | Transportar estado e retomar | A | M | 005 |
| [NX-007](#nx-007) | Publicar telemetria do notebook | A | M | 006 |
| [NX-008](#nx-008) | Ler execuções reais do NOUS | A | M | 006 |
| [NX-009](#nx-009) | Entregar o quiosque de consulta ao PC e ao NOUS | A | M | 007, 008, 047 |
| [NX-031](#nx-031) | Exibir atividade verificável e consumo | A | M | 008 |
| [NX-032](#nx-032) | Correlacionar perguntas, respostas e retomadas | A | S | 031 |

### Índice F3 · Controles e biblioteca

| Tarefa | Entrega | Frente | Prioridade | Depende de |
| --- | --- | --- | --- | --- |
| [NX-010](#nx-010) | Impedir repetição de comandos | A | M | 009 |
| [NX-011](#nx-011) | Controlar mixer por sessão | A | M | 010 |
| [NX-012](#nx-012) | Publicar catálogo de diagnósticos | A | M | 010 |
| [NX-013](#nx-013) | Concentrar avisos e histórico | A | S | 010 |
| [NX-014](#nx-014) | Configurar dez teclas | A | S | 009 |
| [NX-051](#nx-051) | Distinguir recursos do PC e volumes Docker | A | S | 007, 009, 012 |
| [NX-027](#nx-027) | Importar obra | B | S | 002, 047 |
| [NX-028](#nx-028) | Organizar a estante | B | S | 027 |
| [NX-029](#nx-029) | Leitor adaptável | B | S | 028 |
| [NX-030](#nx-030) | Notas e continuidade | B | S | 029 |
| [NX-037](#nx-037) | Organizar a biblioteca de vídeos | B | S | 035 |
| [NX-039](#nx-039) | Combinar vídeos, PDFs e exercícios em trilhas | B | S | 030, 036 |
| [NX-040](#nx-040) | Contar tempo de estudo e cobertura | B | S | 039 |
| [NX-050](#nx-050) | Homologar Leitura e trilhas locais | B | S | 040, 048 |

### Índice F4 · Incidentes e sincronização

| Tarefa | Entrega | Frente | Prioridade | Depende de |
| --- | --- | --- | --- | --- |
| [NX-015](#nx-015) | Detectar falhas sem tela aberta | A | S | 007, 013 |
| [NX-016](#nx-016) | Correlacionar Grafana e cluster | A | S | 012, 015 |
| [NX-017](#nx-017) | Solicitar diagnóstico ao NOUS | A | S | 008, 015 |
| [NX-018](#nx-018) | Controlar tarefas do NOUS | A | S | 010, 017, 032 |
| [NX-019](#nx-019) | Vincular aprovação ao plano | A | S | 017 |
| [NX-020](#nx-020) | Produzir correção revisável | A | S | 019 |
| [NX-041](#nx-041) | Escolher e preparar o armazenamento privado | B | S | 027, 033 |
| [NX-042](#nx-042) | Retomar transferências e servir trechos | B | S | 041 |
| [NX-043](#nx-043) | Sincronizar progresso, notas e agenda | B | S | 040, 042 |
| [NX-049](#nx-049) | Comprovar isolamento e recuperação do acervo remoto | B | S | 043 |

### Índice F5 · Integração e recuperação

| Tarefa | Entrega | Frente | Prioridade | Depende de |
| --- | --- | --- | --- | --- |
| [NX-023](#nx-023) | Ensaiar perda e recuperação | A | S | 011, 012, 014, 016, 018, 020, 032, 051 |
| [NX-024](#nx-024) | Ensaiar a liberação por capacidade | A | S | 023 |
| [NX-044](#nx-044) | Receber uma aula pessoal via WhatsApp | Integração | S | 043, 049 |
| [NX-045](#nx-045) | Ligar a mensagem à trilha e ao Hoje | Integração | S | 044 |

### Índice F6 · Opções fora do núcleo

| Tarefa | Entrega | Frente | Prioridade | Depende de |
| --- | --- | --- | --- | --- |
| [NX-021](#nx-021) | Sinalizar no ESP32 opcional | Extra | W | 015 |
| [NX-022](#nx-022) | Escalar P1 por canal consentido | Extra | W | 013, 015 |
| [NX-038](#nx-038) | Adicionar links de provedores externos | Extra | C | 037 |
| [NX-046](#nx-046) | Oferecer estudo assistido sob demanda | Extra | C | 040, 050 |
| [NX-052](#nx-052) | Validar áudio e consultas no Windows | Extra | C | 011, 012 |

<a id="aceite"></a>

## 4. Aceite do produto

As doze jornadas correspondem à seção 24 da demanda consolidada. Os CT abaixo são os testes principais que compõem cada jornada. A referência não indica que o teste passou. A definição de cada CT está na ficha de mesmo número. Os demais vínculos das fichas contextualizam controles ou regressões complementares.

| Cenário | Prova exigida | Evidência esperada | Testes principais |
| --- | --- | --- | --- |
| CA01 · Ligar o PC ao iPhone | Comparar uma métrica real, interromper a sessão, recuperar dados atuais e revogar o vínculo. | Capturas com hora e origem, evento de retorno e rejeição da credencial revogada. | [CT-005](#nx-005), [CT-006](#nx-006), [CT-007](#nx-007), [CT-009](#nx-009) |
| CA02 · Ajustar volume | Alterar pelo iPhone um fluxo do notebook. Confirmar por leitura no PC e preservar o segundo fluxo. | Dois canais antes e depois do toque. | [CT-010](#nx-010), [CT-011](#nx-011) |
| CA03 · Recuperar diagnóstico | Perder a rede durante uma ação autorizada. Consultar o mesmo pedido e recuperar uma única saída. | Um identificador de intenção e um único processo iniciado. | [CT-010](#nx-010), [CT-012](#nx-012) |
| CA04 · Expor incerteza | Mostrar “execução não confirmada” quando o cartão está em desenvolvimento sem evento atual. Não ratear o total por tarefa. | Projeção com fonte e idade do último evento e custo marcado como indisponível. | [CT-008](#nx-008), [CT-031](#nx-031), [CT-032](#nx-032) |
| CA05 · Organizar o dia | Criar, concluir, reabrir e adiar um afazer. Filtrar sem alterar o percentual global. | Datas, ID estável e totais antes e depois. | [CT-025](#nx-025), [CT-026](#nx-026) |
| CA06 · Ler e retomar | Importar PDF, anotar a página 15 e reabrir na mesma página. Preservar também o caso anterior da página 3. | Par de capturas e identificação da versão da obra. | [CT-027](#nx-027), [CT-028](#nx-028), [CT-029](#nx-029), [CT-030](#nx-030), [CT-050](#nx-050) |
| CA07 · Continuar a aula | Importar MP4, anotar aos 03:15, fechar, reabrir entre 03:12 e 03:18 e saltar pela nota. | Posições observadas, inclusive ao abrir pelo Hoje. | [CT-033](#nx-033), [CT-034](#nx-034), [CT-035](#nx-035), [CT-036](#nx-036), [CT-048](#nx-048) |
| CA08 · Agendar pelo WhatsApp | Receber vídeo, associar ao material e à trilha e reservar 20 minutos amanhã às 19h no fuso de recebimento. | Identidades correlacionadas de mensagem, obra, vínculo e afazer. | [CT-039](#nx-039), [CT-044](#nx-044), [CT-045](#nx-045) |
| CA09 · Evitar duplicata | Repetir o mesmo evento após falha da agenda. Concluir só a etapa ausente, com uma obra, um vínculo de cada tipo solicitado e um afazer. | Contagens antes e depois, inclusive novo pedido legítimo para a mesma obra. | [CT-044](#nx-044), [CT-045](#nx-045) |
| CA10 · Investigar incidente | Detectar a falha, correlacionar, notificar e só então investigar com permissão. Recuperação exige observação nova. | Uma ocorrência, um aviso por regra e uma investigação autorizada. | [CT-013](#nx-013), [CT-015](#nx-015), [CT-016](#nx-016), [CT-017](#nx-017) |
| CA11 · Isolar as contas | Negar acesso cruzado de usuário, dispositivo e agente a arquivos e metadados, incluindo leitura direta pelo executor. | Matriz de duas contas de teste e dispositivo revogado. Verificar zero bytes de dados cruzados. | [CT-002](#nx-002), [CT-027](#nx-027), [CT-033](#nx-033), [CT-049](#nx-049) |
| CA12 · Operar sem IA | Medir separadamente player, leitor e monitoramento periódico com investigação desligada. Zero chamadas de modelos e zero tokens em cada fluxo. | Contadores por atividade e tráfego de teste filtrado. Totais globais não servem como prova. | [CT-015](#nx-015), [CT-029](#nx-029), [CT-034](#nx-034), [CT-048](#nx-048), [CT-050](#nx-050) |

**Decisão de aceite.** O código CA identifica a jornada completa. Um piloto deve validar apenas as capacidades que oferece e declarar explicitamente o restante como pendente. Por exemplo, o resultado de CA12 no player não encerra as provas do leitor e do monitoramento. Para CA11, testar o isolamento do acervo local já no primeiro piloto. Antes da sincronização ou da entrada por WhatsApp, exigir também a verificação remota correspondente.

### Cinco verificações complementares do pedido em quatro partes

- **T1 · Vídeo.** CA07 também exige salto pela nota, além da retomada automática.
- **T2 · Reentrega.** CA08 e CA09 cobrem a integração e a recuperação da etapa incompleta.
- **T3 · Falhas e privacidade.** A prova de isolamento do CA11 se soma a arquivo corrompido, codec incompatível, cota cheia, exclusão cancelada e queda de rede nas tarefas de importação e sincronização.
- **T4 · Compatibilidade.** Testar iPhone 11 em paisagem e retrato, simulação em 896 × 414 e 812 × 330 pixels CSS, áreas seguras, alvos mínimos de 44 × 44, contraste de texto normal de pelo menos 4,5 para 1 e navegação no desktop. Registrar simulação e hardware separadamente.
- **T5 · Uso local.** Verificar ausência de envio de arquivos pessoais por inspeção do tráfego e medir chamadas de IA pelo CA12. São dois resultados distintos.

<a id="requisitos"></a>

## 5. Requisitos e rastreabilidade

Os IDs de RF01 a RF32, RNF01 a RNF19, RN01 a RN12, UC01 a UC14, NX-001 a NX-032 e CT-001 a CT-032 vêm do SDD 1.1. Os títulos originais são abreviados para consulta. A nova numeração a partir de RF33, RNF20, RN13, UC15, NX-033 e CT-033 é proposta. Antes de aprovar, a NXO-003 e a NXO-006 devem conferir colisões no catálogo de trabalho e registrar qualquer equivalência. Preservar um ID existente se o significado já estiver cadastrado.

**Como ler a matriz.** Localize o requisito, abra a tarefa e consulte seus critérios, testes e evidência exigida. Os vínculos são de planejamento. Testes específicos podem cobrir só uma parte de uma jornada. Na consolidação, apontar a evidência efetivamente obtida no registro de execução e na matriz E32.

### Requisitos funcionais

| ID | Objeto da validação | Origem | Tarefas |
| --- | --- | --- | --- |
| RF01 | Vínculo do equipamento | SDD 1.1 | [NX-002](#nx-002), [NX-004](#nx-004), [NX-005](#nx-005) |
| RF02 | Presença e retomada | SDD 1.1 | [NX-003](#nx-003), [NX-006](#nx-006), [NX-007](#nx-007), [NX-009](#nx-009), [NX-023](#nx-023) |
| RF03 | Métricas reais | SDD 1.1 | [NX-003](#nx-003), [NX-007](#nx-007), [NX-009](#nx-009), [NX-051](#nx-051) |
| RF04 | Execuções reais | SDD 1.1 | [NX-003](#nx-003), [NX-008](#nx-008), [NX-009](#nx-009), [NX-018](#nx-018) |
| RF05 | Painel e quiosque | SDD 1.1 | [NX-009](#nx-009), [NX-014](#nx-014), [NX-047](#nx-047) |
| RF06 | Despacho controlado | SDD 1.1 | [NX-003](#nx-003), [NX-004](#nx-004), [NX-010](#nx-010), [NX-012](#nx-012), [NX-018](#nx-018), [NX-023](#nx-023) |
| RF07 | Volume por aplicativo | SDD 1.1 | [NX-011](#nx-011), [NX-052](#nx-052) |
| RF08 | Foco e silêncio | SDD 1.1 | [NX-011](#nx-011), [NX-052](#nx-052) |
| RF09 | Scripts predefinidos | SDD 1.1 | [NX-012](#nx-012), [NX-016](#nx-016), [NX-051](#nx-051), [NX-052](#nx-052) |
| RF10 | Histórico e notificações | SDD 1.1 | [NX-013](#nx-013), [NX-015](#nx-015), [NX-022](#nx-022) |
| RF11 | Personalização | SDD 1.1 | [NX-014](#nx-014), [NX-047](#nx-047) |
| RF12 | Monitor de recursos | SDD 1.1 | [NX-015](#nx-015) |
| RF13 | Ciclo do incidente | SDD 1.1 | [NX-004](#nx-004), [NX-013](#nx-013), [NX-015](#nx-015), [NX-016](#nx-016), [NX-017](#nx-017), [NX-022](#nx-022), [NX-023](#nx-023) |
| RF14 | Infraestrutura observável | SDD 1.1 | [NX-016](#nx-016) |
| RF15 | Análise NOUS | SDD 1.1 | [NX-002](#nx-002), [NX-003](#nx-003), [NX-017](#nx-017) |
| RF16 | Vínculo com a tarefa | SDD 1.1 | [NX-002](#nx-002), [NX-008](#nx-008), [NX-017](#nx-017), [NX-018](#nx-018) |
| RF17 | Controle de execução | SDD 1.1 | [NX-018](#nx-018) |
| RF18 | Plano e autorização | SDD 1.1 | [NX-002](#nx-002), [NX-019](#nx-019), [NX-020](#nx-020) |
| RF19 | Patch e PR | SDD 1.1 | [NX-020](#nx-020) |
| RF20 | Sinal físico | SDD 1.1 | [NX-021](#nx-021) |
| RF21 | Entrega externa | SDD 1.1 | [NX-022](#nx-022) |
| RF22 | Modo seguro | SDD 1.1 | [NX-001](#nx-001), [NX-002](#nx-002), [NX-004](#nx-004), [NX-005](#nx-005), [NX-006](#nx-006), [NX-008](#nx-008), [NX-009](#nx-009), [NX-010](#nx-010), [NX-023](#nx-023), [NX-024](#nx-024), [NX-047](#nx-047) |
| RF23 | Agenda | SDD 1.1 | [NX-025](#nx-025), [NX-036](#nx-036), [NX-048](#nx-048) |
| RF24 | Progresso | SDD 1.1 | [NX-026](#nx-026), [NX-036](#nx-036), [NX-048](#nx-048) |
| RF25 | Calendário | SDD 1.1 | [NX-025](#nx-025), [NX-026](#nx-026) |
| RF26 | Importação | SDD 1.1 | [NX-027](#nx-027), [NX-050](#nx-050) |
| RF27 | Estante | SDD 1.1 | [NX-028](#nx-028) |
| RF28 | Leitor | SDD 1.1 | [NX-029](#nx-029), [NX-050](#nx-050) |
| RF29 | Caderno | SDD 1.1 | [NX-030](#nx-030), [NX-050](#nx-050) |
| RF30 | Atividade | SDD 1.1 | [NX-023](#nx-023), [NX-031](#nx-031) |
| RF31 | Decisão | SDD 1.1 | [NX-032](#nx-032) |
| RF32 | Consumo | SDD 1.1 | [NX-031](#nx-031) |
| RF33 | Importar e deduplicar vídeos locais por perfil | Proposta | [NX-033](#nx-033), [NX-048](#nx-048) |
| RF34 | Reproduzir e retomar por obra e versão | Proposta | [NX-034](#nx-034), [NX-048](#nx-048) |
| RF35 | Anotar, editar e acessar o instante do vídeo | Proposta | [NX-035](#nx-035), [NX-048](#nx-048) |
| RF36 | Ligar estudos à agenda e preservar os materiais | Proposta | [NX-036](#nx-036), [NX-039](#nx-039), [NX-045](#nx-045), [NX-048](#nx-048) |
| RF37 | Organizar a biblioteca, playlists e histórico | Proposta | [NX-037](#nx-037) |
| RF38 | Abrir links externos com as capacidades reais do provedor | Proposta | [NX-038](#nx-038) |
| RF39 | Manter trilhas mistas de leitura, vídeo, exercício e revisão | Proposta | [NX-039](#nx-039), [NX-045](#nx-045), [NX-050](#nx-050) |
| RF40 | Medir tempo ativo, trechos estudados e metas | Proposta | [NX-040](#nx-040), [NX-050](#nx-050) |
| RF41 | Manter catálogo e objetos privados com cotas | Proposta | [NX-041](#nx-041), [NX-049](#nx-049) |
| RF42 | Transferir em partes e ler intervalos de mídia | Proposta | [NX-042](#nx-042), [NX-049](#nx-049) |
| RF43 | Sincronizar posição, agenda, histórico e notas por versão | Proposta | [NX-043](#nx-043), [NX-049](#nx-049) |
| RF44 | Receber material pessoal autorizado com legenda | Proposta | [NX-044](#nx-044), [NX-045](#nx-045) |
| RF45 | Vincular a mensagem à trilha e à agenda sem duplicação | Proposta | [NX-045](#nx-045) |
| RF46 | Consultar fontes de estudo com IA opcional e consentida | Proposta | [NX-046](#nx-046) |
| RF47 | Abrir o painel móvel, tratar suspensão e navegar em paisagem | Proposta | [NX-009](#nx-009), [NX-014](#nx-014), [NX-047](#nx-047), [NX-048](#nx-048) |
| RF48 | Consultar saúde, séries e volumes Docker conforme a capacidade | Proposta | [NX-051](#nx-051) |

### Requisitos não funcionais

| ID | Objeto da validação | Origem | Tarefas |
| --- | --- | --- | --- |
| RNF01 | Isolamento | SDD 1.1 | [NX-001](#nx-001), [NX-002](#nx-002), [NX-004](#nx-004), [NX-005](#nx-005), [NX-008](#nx-008), [NX-013](#nx-013), [NX-014](#nx-014), [NX-016](#nx-016), [NX-017](#nx-017), [NX-018](#nx-018), [NX-019](#nx-019), [NX-020](#nx-020), [NX-024](#nx-024), [NX-033](#nx-033), [NX-035](#nx-035), [NX-041](#nx-041), [NX-042](#nx-042), [NX-043](#nx-043), [NX-044](#nx-044), [NX-049](#nx-049) |
| RNF02 | Autenticação e transporte | SDD 1.1 | [NX-002](#nx-002), [NX-005](#nx-005), [NX-006](#nx-006), [NX-010](#nx-010), [NX-016](#nx-016), [NX-021](#nx-021), [NX-022](#nx-022) |
| RNF03 | Menor privilégio | SDD 1.1 | [NX-002](#nx-002), [NX-010](#nx-010), [NX-011](#nx-011), [NX-012](#nx-012), [NX-016](#nx-016), [NX-017](#nx-017), [NX-018](#nx-018), [NX-019](#nx-019), [NX-020](#nx-020), [NX-024](#nx-024), [NX-049](#nx-049), [NX-051](#nx-051), [NX-052](#nx-052) |
| RNF04 | Privacidade | SDD 1.1 | [NX-002](#nx-002), [NX-003](#nx-003), [NX-007](#nx-007), [NX-008](#nx-008), [NX-012](#nx-012), [NX-013](#nx-013), [NX-016](#nx-016), [NX-017](#nx-017), [NX-020](#nx-020), [NX-021](#nx-021), [NX-022](#nx-022), [NX-038](#nx-038), [NX-041](#nx-041), [NX-044](#nx-044), [NX-046](#nx-046), [NX-049](#nx-049) |
| RNF05 | Atualização | SDD 1.1 | [NX-006](#nx-006), [NX-007](#nx-007), [NX-009](#nx-009), [NX-015](#nx-015), [NX-023](#nx-023), [NX-051](#nx-051) |
| RNF06 | Resposta | SDD 1.1 | [NX-010](#nx-010), [NX-011](#nx-011), [NX-012](#nx-012), [NX-023](#nx-023), [NX-052](#nx-052) |
| RNF07 | Consistência | SDD 1.1 | [NX-003](#nx-003), [NX-004](#nx-004), [NX-006](#nx-006), [NX-010](#nx-010), [NX-011](#nx-011), [NX-015](#nx-015), [NX-017](#nx-017), [NX-018](#nx-018), [NX-019](#nx-019), [NX-020](#nx-020), [NX-022](#nx-022), [NX-023](#nx-023), [NX-032](#nx-032), [NX-042](#nx-042), [NX-043](#nx-043), [NX-044](#nx-044), [NX-045](#nx-045) |
| RNF08 | Uso no celular | SDD 1.1 | [NX-009](#nx-009), [NX-014](#nx-014), [NX-023](#nx-023), [NX-026](#nx-026), [NX-028](#nx-028), [NX-029](#nx-029), [NX-034](#nx-034), [NX-037](#nx-037), [NX-047](#nx-047), [NX-048](#nx-048), [NX-050](#nx-050) |
| RNF09 | Observabilidade | SDD 1.1 | [NX-004](#nx-004), [NX-005](#nx-005), [NX-006](#nx-006), [NX-008](#nx-008), [NX-010](#nx-010), [NX-013](#nx-013), [NX-015](#nx-015), [NX-017](#nx-017), [NX-018](#nx-018), [NX-019](#nx-019), [NX-020](#nx-020), [NX-022](#nx-022), [NX-024](#nx-024), [NX-031](#nx-031) |
| RNF10 | Eficiência | SDD 1.1 | [NX-007](#nx-007), [NX-015](#nx-015), [NX-017](#nx-017), [NX-023](#nx-023), [NX-046](#nx-046), [NX-051](#nx-051) |
| RNF11 | Evolução | SDD 1.1 | [NX-001](#nx-001), [NX-003](#nx-003), [NX-004](#nx-004), [NX-009](#nx-009), [NX-014](#nx-014), [NX-024](#nx-024), [NX-047](#nx-047) |
| RNF12 | Recuperação | SDD 1.1 | [NX-023](#nx-023), [NX-024](#nx-024), [NX-041](#nx-041), [NX-043](#nx-043), [NX-049](#nx-049), [NX-050](#nx-050) |
| RNF13 | Retenção | SDD 1.1 | [NX-004](#nx-004), [NX-013](#nx-013), [NX-023](#nx-023), [NX-041](#nx-041) |
| RNF14 | Compatibilidade | SDD 1.1 | [NX-001](#nx-001), [NX-007](#nx-007), [NX-008](#nx-008), [NX-009](#nx-009), [NX-011](#nx-011), [NX-012](#nx-012), [NX-021](#nx-021), [NX-023](#nx-023), [NX-038](#nx-038), [NX-047](#nx-047), [NX-051](#nx-051), [NX-052](#nx-052) |
| RNF15 | Calendário local | SDD 1.1 | [NX-025](#nx-025), [NX-026](#nx-026), [NX-036](#nx-036), [NX-039](#nx-039), [NX-040](#nx-040), [NX-043](#nx-043), [NX-045](#nx-045) |
| RNF16 | Autonomia | SDD 1.1 | [NX-025](#nx-025), [NX-027](#nx-027), [NX-029](#nx-029), [NX-030](#nx-030), [NX-033](#nx-033), [NX-034](#nx-034), [NX-035](#nx-035), [NX-036](#nx-036), [NX-037](#nx-037), [NX-039](#nx-039), [NX-047](#nx-047), [NX-048](#nx-048), [NX-050](#nx-050) |
| RNF17 | Privacidade | SDD 1.1 | [NX-002](#nx-002), [NX-027](#nx-027), [NX-028](#nx-028), [NX-030](#nx-030), [NX-033](#nx-033), [NX-037](#nx-037), [NX-039](#nx-039), [NX-048](#nx-048), [NX-049](#nx-049), [NX-050](#nx-050) |
| RNF18 | Retomada | SDD 1.1 | [NX-032](#nx-032), [NX-045](#nx-045) |
| RNF19 | Evidência | SDD 1.1 | [NX-031](#nx-031), [NX-032](#nx-032) |
| RNF20 | Fluxo local comum de reprodução, leitura e monitoramento sem IA. Medir zero chamadas e zero tokens por atividade. Provar zero bytes de arquivos pessoais transmitidos no modo local. | Proposta | [NX-015](#nx-015), [NX-033](#nx-033), [NX-034](#nx-034), [NX-035](#nx-035), [NX-036](#nx-036), [NX-038](#nx-038), [NX-046](#nx-046), [NX-048](#nx-048), [NX-050](#nx-050) |
| RNF21 | Retomada da aula a até três segundos da posição salva no teste de 03:15. Medir após fechar e reabrir. | Proposta | [NX-034](#nx-034), [NX-035](#nx-035), [NX-048](#nx-048) |
| RNF22 | Contagem por união de intervalos ativos. A amostra de duas sessões de 10 minutos com 4 sobrepostos deve registrar 16 minutos. | Proposta | [NX-040](#nx-040), [NX-050](#nx-050) |
| RNF23 | Integridade e retomada de arquivos. Em queda controlada, zero partes já confirmadas reenviadas e zero arquivos incompletos publicados. Medir memória por tamanho de arquivo. | Proposta | [NX-041](#nx-041), [NX-042](#nx-042), [NX-044](#nx-044), [NX-049](#nx-049) |
| RNF24 | Sincronização entre dois clientes. Em teste com revisão obsoleta, zero perdas silenciosas de posição, nota ou exclusão confirmada. | Proposta | [NX-043](#nx-043), [NX-049](#nx-049) |
| RNF25 | Reenvio do mesmo evento após falha parcial. Exatamente uma obra, uma relação de cada tipo solicitado e um afazer para a mesma intenção. | Proposta | [NX-044](#nx-044), [NX-045](#nx-045) |

### Regras de negócio

| ID | Objeto da validação | Origem | Tarefas |
| --- | --- | --- | --- |
| RN01 | Propriedade | SDD 1.1 | [NX-001](#nx-001), [NX-002](#nx-002), [NX-003](#nx-003), [NX-004](#nx-004), [NX-005](#nx-005), [NX-006](#nx-006), [NX-007](#nx-007), [NX-008](#nx-008), [NX-013](#nx-013), [NX-014](#nx-014), [NX-016](#nx-016), [NX-017](#nx-017), [NX-019](#nx-019), [NX-021](#nx-021), [NX-025](#nx-025), [NX-027](#nx-027), [NX-028](#nx-028), [NX-030](#nx-030), [NX-041](#nx-041), [NX-042](#nx-042), [NX-044](#nx-044), [NX-049](#nx-049) |
| RN02 | Capacidade | SDD 1.1 | [NX-002](#nx-002), [NX-003](#nx-003), [NX-004](#nx-004), [NX-005](#nx-005), [NX-006](#nx-006), [NX-009](#nx-009), [NX-010](#nx-010), [NX-011](#nx-011), [NX-012](#nx-012), [NX-014](#nx-014), [NX-016](#nx-016), [NX-018](#nx-018), [NX-020](#nx-020), [NX-021](#nx-021), [NX-023](#nx-023), [NX-024](#nx-024), [NX-047](#nx-047), [NX-049](#nx-049), [NX-051](#nx-051), [NX-052](#nx-052) |
| RN03 | Confirmação | SDD 1.1 | [NX-003](#nx-003), [NX-004](#nx-004), [NX-010](#nx-010), [NX-011](#nx-011), [NX-012](#nx-012), [NX-018](#nx-018), [NX-023](#nx-023), [NX-032](#nx-032), [NX-052](#nx-052) |
| RN04 | Áudio | SDD 1.1 | [NX-011](#nx-011), [NX-052](#nx-052) |
| RN05 | Catálogo | SDD 1.1 | [NX-010](#nx-010), [NX-012](#nx-012), [NX-051](#nx-051), [NX-052](#nx-052) |
| RN06 | Ocorrência | SDD 1.1 | [NX-015](#nx-015), [NX-016](#nx-016), [NX-023](#nx-023) |
| RN07 | Severidade | SDD 1.1 | [NX-013](#nx-013), [NX-015](#nx-015), [NX-016](#nx-016), [NX-017](#nx-017), [NX-021](#nx-021), [NX-022](#nx-022) |
| RN08 | Reconhecimento | SDD 1.1 | [NX-013](#nx-013), [NX-015](#nx-015), [NX-022](#nx-022) |
| RN09 | Custo | SDD 1.1 | [NX-015](#nx-015), [NX-017](#nx-017), [NX-022](#nx-022), [NX-031](#nx-031), [NX-046](#nx-046) |
| RN10 | Execução | SDD 1.1 | [NX-001](#nx-001), [NX-002](#nx-002), [NX-004](#nx-004), [NX-008](#nx-008), [NX-017](#nx-017), [NX-018](#nx-018), [NX-019](#nx-019), [NX-020](#nx-020), [NX-031](#nx-031), [NX-032](#nx-032) |
| RN11 | Mudança | SDD 1.1 | [NX-002](#nx-002), [NX-019](#nx-019), [NX-020](#nx-020), [NX-024](#nx-024), [NX-032](#nx-032) |
| RN12 | Degradação | SDD 1.1 | [NX-001](#nx-001), [NX-006](#nx-006), [NX-007](#nx-007), [NX-008](#nx-008), [NX-009](#nx-009), [NX-014](#nx-014), [NX-015](#nx-015), [NX-023](#nx-023), [NX-024](#nx-024), [NX-031](#nx-031), [NX-047](#nx-047), [NX-051](#nx-051) |
| RN13 | Usar a data local do perfil. A agenda pessoal independe do Trello. | Proposta | [NX-025](#nx-025), [NX-026](#nx-026), [NX-036](#nx-036), [NX-039](#nx-039), [NX-040](#nx-040), [NX-043](#nx-043), [NX-045](#nx-045), [NX-048](#nx-048), [NX-050](#nx-050) |
| RN14 | Isolar conteúdo por conta, obra e versão. Título idêntico não transfere progresso ou notas. | Proposta | [NX-027](#nx-027), [NX-028](#nx-028), [NX-029](#nx-029), [NX-030](#nx-030), [NX-033](#nx-033), [NX-034](#nx-034), [NX-035](#nx-035), [NX-036](#nx-036), [NX-037](#nx-037), [NX-038](#nx-038), [NX-039](#nx-039), [NX-041](#nx-041), [NX-042](#nx-042), [NX-043](#nx-043), [NX-044](#nx-044), [NX-048](#nx-048), [NX-049](#nx-049), [NX-050](#nx-050) |
| RN15 | Separar o tempo ativo da cobertura. Saltos e pausas não valem como estudo. Identificar declarações manuais. | Proposta | [NX-034](#nx-034), [NX-035](#nx-035), [NX-039](#nx-039), [NX-040](#nx-040), [NX-043](#nx-043), [NX-050](#nx-050) |
| RN16 | Vincular a intenção ao evento recebido, conta e origem. Reentrega recupera somente etapas incompletas. Nova intenção pode reutilizar uma obra. | Proposta | [NX-044](#nx-044), [NX-045](#nx-045) |
| RN17 | Transferência de dados e uso de IA exigem finalidade e autorização. Dados anexados não concedem autoridade. | Proposta | [NX-033](#nx-033), [NX-038](#nx-038), [NX-041](#nx-041), [NX-042](#nx-042), [NX-043](#nx-043), [NX-044](#nx-044), [NX-046](#nx-046), [NX-047](#nx-047), [NX-048](#nx-048), [NX-049](#nx-049), [NX-050](#nx-050) |

### Casos de uso

| ID | Objeto da validação | Origem | Tarefas |
| --- | --- | --- | --- |
| UC01 | Parear e revogar | SDD 1.1 | [NX-001](#nx-001), [NX-002](#nx-002), [NX-004](#nx-004), [NX-005](#nx-005), [NX-006](#nx-006), [NX-008](#nx-008), [NX-009](#nx-009), [NX-010](#nx-010), [NX-023](#nx-023), [NX-024](#nx-024) |
| UC02 | Consultar painel | SDD 1.1 | [NX-001](#nx-001), [NX-002](#nx-002), [NX-003](#nx-003), [NX-004](#nx-004), [NX-005](#nx-005), [NX-006](#nx-006), [NX-007](#nx-007), [NX-008](#nx-008), [NX-009](#nx-009), [NX-010](#nx-010), [NX-014](#nx-014), [NX-023](#nx-023), [NX-024](#nx-024), [NX-051](#nx-051) |
| UC03 | Controlar áudio | SDD 1.1 | [NX-003](#nx-003), [NX-004](#nx-004), [NX-010](#nx-010), [NX-011](#nx-011), [NX-012](#nx-012), [NX-018](#nx-018), [NX-023](#nx-023), [NX-052](#nx-052) |
| UC04 | Rodar diagnóstico | SDD 1.1 | [NX-003](#nx-003), [NX-004](#nx-004), [NX-010](#nx-010), [NX-012](#nx-012), [NX-013](#nx-013), [NX-015](#nx-015), [NX-016](#nx-016), [NX-018](#nx-018), [NX-022](#nx-022), [NX-023](#nx-023), [NX-051](#nx-051), [NX-052](#nx-052) |
| UC05 | Acompanhar execução | SDD 1.1 | [NX-001](#nx-001), [NX-002](#nx-002), [NX-003](#nx-003), [NX-004](#nx-004), [NX-005](#nx-005), [NX-006](#nx-006), [NX-008](#nx-008), [NX-009](#nx-009), [NX-010](#nx-010), [NX-012](#nx-012), [NX-017](#nx-017), [NX-018](#nx-018), [NX-023](#nx-023), [NX-024](#nx-024) |
| UC06 | Gerenciar incidente | SDD 1.1 | [NX-004](#nx-004), [NX-013](#nx-013), [NX-015](#nx-015), [NX-016](#nx-016), [NX-017](#nx-017), [NX-022](#nx-022), [NX-023](#nx-023) |
| UC07 | Solicitar análise | SDD 1.1 | [NX-002](#nx-002), [NX-003](#nx-003), [NX-008](#nx-008), [NX-017](#nx-017), [NX-018](#nx-018) |
| UC08 | Decidir sobre mudança | SDD 1.1 | [NX-002](#nx-002), [NX-019](#nx-019), [NX-020](#nx-020) |
| UC09 | Escalar P1 | SDD 1.1 | [NX-004](#nx-004), [NX-013](#nx-013), [NX-015](#nx-015), [NX-016](#nx-016), [NX-017](#nx-017), [NX-021](#nx-021), [NX-022](#nx-022), [NX-023](#nx-023) |
| UC10 | Editar quiosque | SDD 1.1 | [NX-009](#nx-009), [NX-014](#nx-014), [NX-047](#nx-047) |
| UC11 | Planejar o dia | SDD 1.1 | [NX-025](#nx-025), [NX-026](#nx-026), [NX-036](#nx-036), [NX-048](#nx-048) |
| UC12 | Organizar estante | SDD 1.1 | [NX-027](#nx-027), [NX-028](#nx-028), [NX-050](#nx-050) |
| UC13 | Continuar leitura | SDD 1.1 | [NX-029](#nx-029), [NX-030](#nx-030), [NX-050](#nx-050) |
| UC14 | Conferir espera | SDD 1.1 | [NX-031](#nx-031), [NX-032](#nx-032) |
| UC15 | Importar e organizar aulas | Proposta | [NX-033](#nx-033), [NX-037](#nx-037), [NX-038](#nx-038) |
| UC16 | Reproduzir, anotar e continuar uma aula | Proposta | [NX-034](#nx-034), [NX-035](#nx-035), [NX-037](#nx-037), [NX-038](#nx-038), [NX-048](#nx-048) |
| UC17 | Abrir o material do dia | Proposta | [NX-036](#nx-036), [NX-039](#nx-039), [NX-045](#nx-045), [NX-048](#nx-048) |
| UC18 | Executar uma trilha e conferir a evolução | Proposta | [NX-039](#nx-039), [NX-040](#nx-040), [NX-050](#nx-050) |
| UC19 | Sincronizar e recuperar o acervo | Proposta | [NX-041](#nx-041), [NX-042](#nx-042), [NX-043](#nx-043), [NX-049](#nx-049) |
| UC20 | Enviar um material, resolver uma ambiguidade e agendar | Proposta | [NX-044](#nx-044), [NX-045](#nx-045) |
| UC21 | Perguntar sobre um instante com referência à fonte | Proposta | [NX-046](#nx-046) |
| UC22 | Abrir e retomar o quiosque no telefone | Proposta | [NX-047](#nx-047), [NX-048](#nx-048) |

### Pontos técnicos que precisam permanecer verificáveis

- A base de referência é o monólito modular do TBFernandes Software. Confirmar a decisão arquitetural e o reaproveitamento de learning, course-library, study-materials, notifications, work e assistant antes de criar módulos. A opção de um conector local não cria, por si só, um repositório novo.
- Aplicar os ADRs vigentes no projeto. Verificar módulos NestJS e TypeORM, domínio isolado, um schema por módulo, sem FK entre schemas, owner_id e version, UUID v7, migrações SQL versionadas, consultas por Lookup e eventos após commit. Validar entradas e erros em pt-BR, autenticação e proteção XSRF. Checar o export estático do frontend e o desktop.
- Manter tokens de tema, Geist, Lucide, foco por teclado, diálogo para edição, painel de detalhes e confirmação na exclusão. Oferecer estados de carregamento, vazio, recurso indisponível e falha recuperável. Documentar limites reais do iOS antes de prometer orientação fixa, tela ativa ou execução em segundo plano.
- A conexão de referência parte do PC e é autenticada e revogável. Avaliar no ADR as alternativas de transporte. O modo local de teste não deve expor uma porta de controle do notebook à rede. Desativar integrações externas até comprovar permissões.
- As metas do SDD são propostas. Para RNF05, conferir amostragem de 3,5 s, P95 de idade de até 6 s, marcação de dado antigo após 10 s e ausência após 20 s. Em RNF06, medir P95 do aceite até 500 ms e confirmação de áudio até 1,5 s em rede de teste. Registrar o ambiente.
- Em RNF10, medir o coletor por 60 minutos, com meta média de até 2% de um núcleo e 150 MiB de memória residente. Em RNF12, ensaiar 24 h, perda máxima de 10 minutos de dados e recuperação em 30 minutos como objetivos. Confirmar retenção e política de backup antes de usar dados reais.
- Para RN06, o exemplo de monitoramento abre P2 na terceira amostra consecutiva de pelo menos 90% e rearma abaixo de 87%. P1 requer indisponibilidade confirmada de serviço classificado como crítico e regra autorizada. Uma amostra ausente não encerra incidente.

<a id="backlog"></a>

## 6. Backlog detalhado

**Uso pelos agentes.** Buscar o título exato da tarefa e consultar sua ficha até o próximo título. As fichas agrupam os 20 campos da seção 23. ID e título estão no cabeçalho. Frente, prioridade e fase valem conforme o índice. TBF designa o repositório tbfernandes-software. CON identifica o componente do computador, com localização a confirmar pelo inventário. “NOUS via contrato” indica integração com o serviço autorizado. Quando exigir uma mudança no código do NOUS, registrar a dependência no projeto responsável e obter autorização específica.

**Condição de entrada comum.** Confirmar o ID e o escopo aprovados, ler os requisitos pertinentes, conferir dependências e ausência de duplicatas, identificar ambiente de teste, responsável, riscos e forma de reversão. Se uma entrega anterior satisfaz a ficha, validar a evidência e aproveitar o trabalho. Em cada fatia, incluir migração, domínio, caso de uso, contrato e interface quando aplicáveis, respeitando os padrões locais.

**Condição de conclusão comum.** Demonstrar aceite e falha esperada, revisar alterações, executar verificações aplicáveis do repositório, registrar resultados e desvios e vincular evidência sanitizada à revisão. Usar os comandos reais de lint, tipos, testes unitários, integração, e2e e build conforme a mudança. Uma verificação obrigatória sem evidência permanece pendente. Antes de habilitar um piloto, testar perda de rede, retorno à versão anterior e integridade dos dados no próprio recorte.

<a id="f0"></a>

### F0 · Base e limites

<a id="nx-001"></a>

#### NX-001 · Inventariar os três ambientes

- **Objetivo** — Fixar uma base verificável. **Justificativa** — Evita implementar novamente capacidades existentes.
- **Escopo** — Registrar revisões, pontos de extensão e lacunas sem alterar sistemas. **Descrição técnica** — Identificar TBFernandes, conector e NOUS. Registrar revisões, árvore suja, regras do projeto, SO, testes, políticas, conta e locais reais de extensão. Mapear lacunas sem alterar código.
- **Requisitos** — RF22, RNF01, RNF11, RNF14. **Regras** — RN01, RN10, RN12. **Casos de uso** — UC01, UC02, UC05. **Cenários relacionados** — CA01, CA04.
- **Dependências** — Nenhuma. **Agente responsável** — Atlas + responsável técnico. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — docs, work, learning, assistant, integrações.
- **Complexidade** — Pequena. **Esforço estimado** — 4–8 h.
- **Critérios de aceite** — Acesso de leitura aos projetos autorizados. Comparar cada afirmação desta especificação com o código atual. O inventário contém caminho, símbolo, revisão e decisão para cada dependência.
- **Testes necessários** — CT-001 · Inspeção do inventário contra o código. **Cenário de falha** — Repositório ausente fica como lacuna, sem inventar API nem copiar arquivos de trabalho.
- **Evidência esperada** — Inventário de capacidades, revisões consultadas e resultado da linha de base. **Reversão** — Retirar referências inválidas, preservando versões já aprovadas.
- **Condições de conclusão** — Inventário revisado, com evidência por capacidade e lacunas identificadas.

<a id="nx-002"></a>

#### NX-002 · Fixar fronteiras e permissões

- **Objetivo** — Definir o limite de cada conta. **Justificativa** — A aplicação reúne contextos de sensibilidades diferentes.
- **Escopo** — Matriz de acesso, isolamento de arquivos e fronteiras das duas frentes. **Descrição técnica** — Especificar o vínculo de conta, a origem de cada permissão e as chaves de recurso. Validar onde pode trafegar informação profissional e bloquear rotas sem política explícita.
- **Requisitos** — RF01, RF15, RF16, RF18, RF22, RNF01, RNF02, RNF03, RNF04, RNF17. **Regras** — RN01, RN02, RN10, RN11. **Casos de uso** — UC01, UC02, UC05, UC07, UC08. **Cenários relacionados** — CA01, CA11.
- **Dependências** — [NX-001](#nx-001). **Agente responsável** — Arquitetura + NOUS. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — identity, políticas, dispositivos.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Um projeto pessoal e um de trabalho fictícios. Simular consulta, diagnóstico e publicação em cada conta. Uma matriz documenta executor, escopo, canal e dados autorizados.
- **Testes necessários** — CT-002 · Testes de política com dois perfis sintéticos. **Cenário de falha** — Sem executor profissional compatível, negar o acesso e não usar a conta pessoal.
- **Evidência esperada** — Decisão de arquitetura e teste de política. **Reversão** — Restaurar a última política válida e deixar integrações sem permissão desligadas.
- **Condições de conclusão** — Decisão documentada, exemplos verificados e limitações registradas.

<a id="f1"></a>

### F1 · iPhone e estudos locais

<a id="nx-047"></a>

#### NX-047 · Abrir o Nexus Ops no iPhone

- **Objetivo** — Usar a interface em paisagem a partir da tela inicial. **Justificativa** — Validar o dispositivo principal antes de depender de integrações.
- **Escopo** — Atalhos, Hoje, Áudio, Sistema, Leitura e Vídeos. Funcionalidades entram por capacidade. **Descrição técnica** — Projetar web app instalável, sessão por perfil, temas por tokens e seis áreas. Criar grade de dez atalhos, retrato alternativo, áreas seguras e desktop com Ctrl K e Ctrl B. Exibir recursos pendentes como indisponíveis e tratar retorno após suspensão.
- **Requisitos** — RF05, RF11, RF22, RF47, RNF08, RNF11, RNF14, RNF16. **Regras** — RN02, RN12, RN17. **Casos de uso** — UC10, UC22. **Cenários relacionados** — CA01, CA05, CA07.
- **Dependências** — [NX-002](#nx-002). **Agente responsável** — Frontend + design + QA. **Repositório** — TBF. **Módulos ou arquivos** — estrutura web, sessão, navegação, estilos e manifesto.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Abrir no Safari e testar instalação conforme suporte. Nos recortes 896 × 414 e 812 × 330, as dez teclas cabem sem rolagem, com alvos de 44 × 44 pixels CSS ou mais. Registrar o modo realmente disponível.
- **Testes necessários** — CT-047 · Teste visual, acessibilidade, teclado, suspensão e orientação. **Cenário de falha** — Orientação ou tela cheia indisponível mantém navegação utilizável. Nenhum dado de demonstração aparece como real.
- **Evidência esperada** — Capturas e roteiro de teste, discriminando simulação e iPhone físico. **Reversão** — Reativar a navegação anterior sem apagar o armazenamento pessoal.
- **Condições de conclusão** — Navegação e suporte do dispositivo documentados. A prova física de cada piloto permanece em sua tarefa de homologação.

<a id="nx-025"></a>

#### NX-025 · Agenda local

- **Objetivo** — Planejar o dia sem depender do PC. **Justificativa** — A agenda pessoal precisa estar disponível mesmo sem agentes.
- **Escopo** — Criar, editar, excluir e adiar com data, hora opcional, categoria e fuso. **Descrição técnica** — Usar calendário por perfil com America/Sao_Paulo como valor inicial. Guardar afazeres à parte das demandas de desenvolvimento.
- **Requisitos** — RF23, RF25, RNF15, RNF16. **Regras** — RN01, RN13. **Casos de uso** — UC11. **Cenários relacionados** — CA05.
- **Dependências** — [NX-002](#nx-002), [NX-047](#nx-047). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Hoje, agenda e calendário local.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Adiar o afazer das 23h59 mantém o mesmo ID apenas na nova data. Criar e editar sem cartão Trello. Cancelar uma exclusão mantém o registro.
- **Testes necessários** — CT-025 · Teste de calendário, meia-noite e recarga. **Cenário de falha** — Título vazio deve ser recusado.
- **Evidência esperada** — Teste em navegador com registros antes e depois da recarga. **Reversão** — Desligar a função e preservar registros anteriores.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-026"></a>

#### NX-026 · Progresso e filtros

- **Objetivo** — Acompanhar o total real do dia. **Justificativa** — Um filtro não deve inflar a porcentagem concluída.
- **Escopo** — Ordenar, concluir, reabrir e recalcular o progresso circular. **Descrição técnica** — Calcular o indicador a partir do conjunto da data antes de filtrar. Tratar dia vazio e diferenciar itens pessoais de exemplos.
- **Requisitos** — RF24, RF25, RNF08, RNF15. **Regras** — RN13. **Casos de uso** — UC11. **Cenários relacionados** — CA05.
- **Dependências** — [NX-025](#nx-025). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Hoje, filtros e progresso.
- **Complexidade** — Pequena. **Esforço estimado** — 4–8 h.
- **Critérios de aceite** — Concluir um de dois itens e filtrar por pendentes mantém o indicador em 50%. Reabrir o concluído e adiar para amanhã muda os dois dias corretamente.
- **Testes necessários** — CT-026 · Teste de estado e navegação entre dias. **Cenário de falha** — Limpar exemplos preserva edições e itens próprios.
- **Evidência esperada** — Teste em navegador com registros antes e depois da recarga. **Reversão** — Desligar a função e preservar registros anteriores.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-033"></a>

#### NX-033 · Importar uma aula no dispositivo

- **Objetivo** — Guardar um MP4 compatível no perfil. **Justificativa** — A primeira aula deve estar disponível sem acesso ao PC.
- **Escopo** — Entrada local de mídia própria com progresso, falha e cancelamento. **Descrição técnica** — Usar o seletor do celular e arrastar e soltar no desktop. Verificar contêiner, codec, duração e espaço antes de concluir. Deduplicar por conteúdo no perfil e criar miniatura quando possível.
- **Requisitos** — RF33, RNF01, RNF16, RNF17, RNF20. **Regras** — RN14, RN17. **Casos de uso** — UC15. **Cenários relacionados** — CA07, CA11, CA12.
- **Dependências** — [NX-047](#nx-047). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Vídeos, seletor e biblioteca local.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Importar o mesmo MP4 duas vezes resulta em uma obra reproduzível. A tela indica progresso e permite cancelar.
- **Testes necessários** — CT-033 · Integração local e inspeção do tráfego. **Cenário de falha** — Codec incompatível, arquivo corrompido ou cota esgotada não danificam o acervo existente.
- **Evidência esperada** — Ficha de teste com tamanho, duração, contagem antes e depois e ausência de transmissão. **Reversão** — Remover apenas temporários desta tentativa e desativar novas importações.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-034"></a>

#### NX-034 · Reproduzir e retomar por versão

- **Objetivo** — Retomar a aula depois de fechar o app. **Justificativa** — A posição salva deve representar a sessão mais recente.
- **Escopo** — Player, capacidades por dispositivo e continuidade. **Descrição técnica** — Persistir posição durante o uso, ao pausar, ocultar e sair. Oferecer pausa, barra de tempo, saltos de dez segundos, volume quando disponível, velocidade de 0,5× a 2×, tela cheia, legendas e janela flutuante conforme suporte.
- **Requisitos** — RF34, RNF08, RNF16, RNF20, RNF21. **Regras** — RN14, RN15. **Casos de uso** — UC16. **Cenários relacionados** — CA07, CA12.
- **Dependências** — [NX-033](#nx-033). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Vídeos, player e histórico.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Pausar em 03:15, sair e reabrir entre 03:12 e 03:18. O modo comum registra zero chamadas de IA.
- **Testes necessários** — CT-034 · Teste de mídia local no Safari e desktop. **Cenário de falha** — Sem suporte a uma ação, informar a limitação e manter reprodução básica. Rejeitar gravação antiga após retorno intencional.
- **Evidência esperada** — Posições, versões e contador de chamadas por sessão. **Reversão** — Voltar ao player anterior sem apagar posição ou material.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-035"></a>

#### NX-035 · Anotar e saltar para um instante

- **Objetivo** — Voltar diretamente ao ponto de uma dúvida. **Justificativa** — Uma anotação sem posição perde contexto.
- **Escopo** — Criar, editar e excluir notas com horário clicável. **Descrição técnica** — Salvar o instante em segundos com perfil, obra e versão. Permitir edição e exclusão, ordenar os marcadores e confirmar antes de remover notas.
- **Requisitos** — RF35, RNF01, RNF16, RNF20, RNF21. **Regras** — RN14, RN15. **Casos de uso** — UC16. **Cenários relacionados** — CA07, CA11.
- **Dependências** — [NX-034](#nx-034). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Vídeos, notas e marcadores.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — A nota de 03:15 abre o ponto correto após recarga. Outra obra de mesmo título não a exibe.
- **Testes necessários** — CT-035 · Teste de navegação por nota, edição, remoção e troca de versão. **Cenário de falha** — Uma posição fora da duração informa a inconsistência e preserva a nota.
- **Evidência esperada** — Registro da nota de teste e posição real do player antes e depois do salto. **Reversão** — Desligar navegação por notas e preservar o caderno.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-036"></a>

#### NX-036 · Abrir a aula pelo Hoje

- **Objetivo** — Transformar uma aula em compromisso de estudo. **Justificativa** — A agenda é a entrada diária do piloto de estudos.
- **Escopo** — Atalho de estudo, objetivo e integridade do material. **Descrição técnica** — Associar um afazer à obra e ao objetivo de tempo. Guardar ID estável e resolver o material no perfil ativo. Admitir leitura e exercício através do mesmo contrato quando disponíveis.
- **Requisitos** — RF23, RF24, RF36, RNF15, RNF16, RNF20. **Regras** — RN13, RN14. **Casos de uso** — UC11, UC17. **Cenários relacionados** — CA05, CA07.
- **Dependências** — [NX-025](#nx-025), [NX-026](#nx-026), [NX-035](#nx-035). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Hoje e ligação com Vídeos.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Abrir o afazer retoma a aula. Remover o afazer conserva a obra e as notas. O item nunca cria demanda no NOUS.
- **Testes necessários** — CT-036 · Ponta a ponta com conector e NOUS desligados. **Cenário de falha** — Material excluído mantém o afazer editável e oferece vínculo manual, sem abrir outro título.
- **Evidência esperada** — Fluxo gravado de criação, retomada e remoção com contagem de obras. **Reversão** — Desativar abertura direta sem excluir agenda nem materiais.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-048"></a>

#### NX-048 · Homologar o primeiro piloto de estudos

- **Objetivo** — Usar o iPhone sem conector e sem execução de IA. **Justificativa** — O piloto deve demonstrar o fluxo inteiro com uma aula real de teste.
- **Escopo** — Teste físico e evidências de uso local, sem publicar a versão. **Descrição técnica** — Com o aplicativo previamente carregado, desligar o conector e o NOUS, importar MP4, abrir pelo Hoje, pausar, anotar e reabrir. Validar falhas de armazenamento e registrar limites do modo offline.
- **Requisitos** — RF23, RF24, RF33, RF34, RF35, RF36, RF47, RNF08, RNF16, RNF17, RNF20, RNF21. **Regras** — RN13, RN14, RN17. **Casos de uso** — UC11, UC16, UC17, UC22. **Cenários relacionados** — CA05, CA07, CA11, CA12.
- **Dependências** — [NX-036](#nx-036). **Agente responsável** — QA + proprietário. **Repositório** — TBF. **Módulos ou arquivos** — testes mobile, Hoje e Vídeos.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — No iPhone físico, a posição retorna a 03:15 ± 3 s e a nota leva ao instante correto. Nenhum arquivo pessoal sai do dispositivo. Chamadas e tokens de IA iguais a zero.
- **Testes necessários** — CT-048 · Homologação manual, teste automatizado do fluxo e medição de tráfego. **Cenário de falha** — Sem aparelho, registrar simulação e manter a homologação física pendente. Cota cheia preserva a aula anterior.
- **Evidência esperada** — Roteiro com versão do iOS, capturas, contadores, tráfego filtrado e resultado de cada passo. **Reversão** — Desativar o acesso ao piloto com problema, mantendo biblioteca, notas e agenda.
- **Condições de conclusão** — Evidência física registrada, com dispositivo, sistema, versão e resultado.

<a id="f2"></a>

### F2 · Consulta operacional

<a id="nx-003"></a>

#### NX-003 · Validar contrato sem efeitos

- **Objetivo** — Alinhar consumidor e provedor. **Justificativa** — Mudanças de contrato podem disparar efeitos indevidos.
- **Escopo** — Exemplos sintéticos e compatibilidade de versões. **Descrição técnica** — Conferir contratos OpenAPI e esquemas do SDD com os provedores. Usar um simulador isolado e incluir consumidores de versões anteriores.
- **Requisitos** — RF02, RF03, RF04, RF06, RF15, RNF04, RNF07, RNF11, RNF11. **Regras** — RN01, RN02, RN03. **Casos de uso** — UC02, UC03, UC04, UC05, UC07. **Cenários relacionados** — CA01, CA03, CA04.
- **Dependências** — [NX-002](#nx-002). **Agente responsável** — Backend + QA. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — contratos HTTP, eventos e integração.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Mensagens válidas e inválidas do pacote. Passar os exemplos nos validadores da aplicação. Consumidor e provedor aceitam os mesmos objetos válidos.
- **Testes necessários** — CT-003 · Contrato e validação de esquema. **Cenário de falha** — Versão desconhecida e campo extra falham antes de modificar estado.
- **Evidência esperada** — Relatório dos contratos e diferenças propostas. **Reversão** — Manter o contrato anterior ativo.
- **Condições de conclusão** — Decisão documentada, exemplos verificados e limitações registradas.

<a id="nx-004"></a>

#### NX-004 · Criar domínio e persistência

- **Objetivo** — Persistir vínculos e intenções. **Justificativa** — Uma falha de gravação não deve publicar eventos.
- **Escopo** — Migração aditiva, domínio, persistência e eventos após confirmação. **Descrição técnica** — Conforme a decisão arquitetural, integrar o domínio operacional, regras puras, repositórios TypeORM e migração aditiva. Testar acesso por Lookup, versão, unicidade e publicação após commit.
- **Requisitos** — RF01, RF06, RF13, RF22, RNF01, RNF07, RNF09, RNF11, RNF13. **Regras** — RN01, RN02, RN03, RN10. **Casos de uso** — UC01, UC02, UC03, UC04, UC05, UC06, UC09. **Cenários relacionados** — CA01, CA03, CA11.
- **Dependências** — [NX-002](#nx-002), [NX-003](#nx-003). **Agente responsável** — API TBFernandes. **Repositório** — TBF. **Módulos ou arquivos** — operations proposto, migrations, identity.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Banco descartável com dois donos. Concorrer na criação e forçar rollback de uma transação. Existe um vínculo por chave e somente fatos confirmados geram eventos.
- **Testes necessários** — CT-004 · Unidade, integração e teste de arquitetura. **Cenário de falha** — Atualização com versão antiga retorna conflito e rollback não dispara evento.
- **Evidência esperada** — Migração, testes de domínio e architecture.spec.ts. **Reversão** — Desativar módulo e preservar tabelas.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-005"></a>

#### NX-005 · Parear e revogar o PC

- **Objetivo** — Ligar o iPhone a um único notebook. **Justificativa** — O dono precisa conseguir remover o acesso.
- **Escopo** — Pareamento, código de uso único, confirmação e revogação. **Descrição técnica** — Criar solicitação curta, comparar frase nas duas telas e trocar prova local de uso único por credencial revogável no cofre do sistema. Limitar tentativas e escopos.
- **Requisitos** — RF01, RF22, RNF01, RNF02, RNF09. **Regras** — RN01, RN02. **Casos de uso** — UC01, UC02, UC05. **Cenários relacionados** — CA01, CA11.
- **Dependências** — [NX-004](#nx-004). **Agente responsável** — Identidade + conector. **Repositório** — TBF + CON. **Módulos ou arquivos** — identity, dispositivos, conector.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Dono autenticado e notebook sem vínculo. Confirmar nos dois lados e revogar pelo painel. O PC conecta só para leitura e perde a sessão em até 5 s após revogação. Verificar uso único e confirmação do mesmo dispositivo no iPhone e no PC.
- **Testes necessários** — CT-005 · Teste de ponta a ponta nos dois dispositivos. **Cenário de falha** — Código vencido, reaproveitado ou de outro solicitante não emite credencial.
- **Evidência esperada** — E2E de vínculo, expiração e revogação. **Reversão** — Invalidar credenciais e remover material local.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-006"></a>

#### NX-006 · Transportar estado e retomar

- **Objetivo** — Retomar a sessão sem regredir dados. **Justificativa** — O iPhone pode suspender a interface e o notebook pode dormir.
- **Escopo** — Conexão de saída, sequência, heartbeat e recuperação. **Descrição técnica** — Iniciar WSS de saída pelo PC. Implementar heartbeat, sessão, sequência e snapshot autenticado. Aplicar reconexão com espera progressiva e dispersão aleatória. Incluir início automático configurável e reinício do conector sem criar outra identidade.
- **Requisitos** — RF02, RF22, RNF02, RNF05, RNF07, RNF09. **Regras** — RN01, RN02, RN12. **Casos de uso** — UC01, UC02, UC05. **Cenários relacionados** — CA01.
- **Dependências** — [NX-005](#nx-005). **Agente responsável** — API + conector. **Repositório** — TBF + CON. **Módulos ou arquivos** — sessão WSS, eventos e presença.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — PC ativo e cursor conhecido. Cortar rede por 25 s e voltar. O estado indica perda e retoma por snapshot sem regredir sequência.
- **Testes necessários** — CT-006 · Integração com perda de rede e reinício. **Cenário de falha** — Mensagem atrasada da sessão antiga é descartada e lacuna força sincronização.
- **Evidência esperada** — Traço de reconexão com tempos. **Reversão** — Encerrar canal e mostrar offline.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-007"></a>

#### NX-007 · Publicar telemetria do notebook

- **Objetivo** — Conferir CPU, RAM, disco e rede. **Justificativa** — O painel precisa refletir o computador selecionado.
- **Escopo** — Coleta compatível, escala, instante e capacidades. **Descrição técnica** — Verificar e adaptar a coleta de estado.mjs se compatível. Normalizar unidades e capacidade, publicar amostra com hora e remover nomes de interfaces, processos e caminhos.
- **Requisitos** — RF02, RF03, RNF04, RNF05, RNF10, RNF14. **Regras** — RN01, RN12. **Casos de uso** — UC02. **Cenários relacionados** — CA01, CA12.
- **Dependências** — [NX-006](#nx-006). **Agente responsável** — Conector. **Repositório** — TBF + CON. **Módulos ou arquivos** — coletor, telemetria e Sistema.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — PC real com carga controlada. Variar uso de CPU e abrir Sistema. O valor em tela acompanha duas amostras do PC dentro da meta. O coletor funciona sem IA. Reportar recurso indisponível separadamente.
- **Testes necessários** — CT-007 · Comparação com amostras do sistema e medição de recursos. **Cenário de falha** — Sem suporte à rede aparece indisponível, nunca zero inventado.
- **Evidência esperada** — Comparativo coleta local e snapshot. **Reversão** — Parar envio e manter painel local.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-008"></a>

#### NX-008 · Ler execuções reais do NOUS

- **Objetivo** — Exibir uma execução consultável. **Justificativa** — O cartão isolado pode estar desatualizado.
- **Escopo** — Consulta a fonte autorizada com paginação e ID estável. **Descrição técnica** — Implementar consulta local paginada pelo serviço público confirmado no inventário. Projetar tarefa real de teste, fase, papel e última atualização, sem enviar conversa bruta.
- **Requisitos** — RF04, RF16, RF22, RNF01, RNF04, RNF09, RNF14. **Regras** — RN01, RN10, RN12. **Casos de uso** — UC01, UC02, UC05, UC07. **Cenários relacionados** — CA04, CA11.
- **Dependências** — [NX-006](#nx-006). **Agente responsável** — Integração + QA. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — consulta NOUS, projeções e Agentes.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Uma tarefa de teste existente na conta autorizada. Consultar lista e detalhe pelo painel. O ID coincide com a fonte de verdade e a leitura não cria tarefa ou cartão.
- **Testes necessários** — CT-008 · Contrato e leitura de uma execução conhecida. **Cenário de falha** — Com NOUS indisponível a tela avisa, remove controles e mantém métricas do PC.
- **Evidência esperada** — Teste do provedor e ID correlacionado. **Reversão** — Desativar leitura NOUS.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-009"></a>

#### NX-009 · Entregar o quiosque de consulta ao PC e ao NOUS

- **Objetivo** — Usar o iPhone como painel operacional. **Justificativa** — O piloto precisa provar a comunicação real de ponta a ponta.
- **Escopo** — Métrica, tarefa, desconexão e retomada em modo de consulta. **Descrição técnica** — Criar feature de operações, modos separados, painel e grade horizontal acessível. Integrar snapshot, origem, atualização, loading, vazio, falha e retorno do segundo plano.
- **Requisitos** — RF02, RF03, RF04, RF05, RF22, RF47, RNF05, RNF08, RNF11, RNF14. **Regras** — RN02, RN12. **Casos de uso** — UC01, UC02, UC05, UC10. **Cenários relacionados** — CA01, CA04.
- **Dependências** — [NX-007](#nx-007), [NX-008](#nx-008), [NX-047](#nx-047). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — quiosque, Sistema, Agentes.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — iPhone deitado com notebook pareado. Navegar entre Atalhos, Sistema, Agentes e voltar após suspensão. As dez teclas cabem sem rolagem e os estados reais reaparecem com hora correta. No mesmo teste, mostrar uma métrica e uma execução reais, cortar a conexão, recuperar e revogar.
- **Testes necessários** — CT-009 · Safari físico, recortes visuais e sessão interrompida. **Cenário de falha** — Perda de presença ou modo simulado nunca habilita um efeito real.
- **Evidência esperada** — Vídeo ou sessão documentada no aparelho com comparação de horários, duas larguras, perda, retomada e revogação. **Reversão** — Voltar ao painel de leitura anterior.
- **Condições de conclusão** — Evidência física registrada, com dispositivo, sistema, versão e resultado.

<a id="nx-031"></a>

#### NX-031 · Exibir atividade verificável e consumo

- **Objetivo** — Exibir a última evidência de trabalho. **Justificativa** — Estado do quadro e totais diários podem levar a conclusões erradas.
- **Escopo** — Separar demanda, cartão, processo, tentativa, executor, espera, evento e escopo de custo. **Descrição técnica** — Exibir projeto, papel, ferramentas, modelo, dependências e última atividade apenas quando a fonte informar. Manter totais do período separados dos custos de cada tarefa.
- **Requisitos** — RF30, RF32, RNF09, RNF19. **Regras** — RN09, RN10, RN12. **Casos de uso** — UC14. **Cenários relacionados** — CA04.
- **Dependências** — [NX-008](#nx-008). **Agente responsável** — Integração + QA. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — Agentes, execuções e custos.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Um cartão em desenvolvimento sem evento recente aparece com execução não confirmada. Havendo apenas totais diários, o custo individual fica indisponível.
- **Testes necessários** — CT-031 · Teste de projeção, ausência de dados e horários. **Cenário de falha** — Um agregado nunca prova custo de uma tarefa.
- **Evidência esperada** — Eventos sintéticos e teste de contrato. **Reversão** — Desligar a função e preservar registros anteriores.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-032"></a>

#### NX-032 · Correlacionar perguntas, respostas e retomadas

- **Objetivo** — Conservar a ligação entre pergunta e resposta. **Justificativa** — Uma resposta correta pode chegar quando já existe outra tentativa.
- **Escopo** — Exibir decisões, correlação e retomada pelo mecanismo oficial. **Descrição técnica** — Consultar a espera por conta, demanda, execução, tentativa, revisão e pergunta. Se faltar contrato de retomada, exibir a lacuna e manter a ação indisponível.
- **Requisitos** — RF31, RNF07, RNF18, RNF19. **Regras** — RN03, RN10, RN11. **Casos de uso** — UC14. **Cenários relacionados** — CA04.
- **Dependências** — [NX-031](#nx-031). **Agente responsável** — Integração + QA. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — Agentes, espera humana e tentativas.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Duas perguntas e uma resposta tardia ou duplicada produzem no máximo uma retomada por espera válida. Sem contrato de retomada, registrar bloqueio da ação.
- **Testes necessários** — CT-032 · Contrato com duplicata, atraso, reinício e concorrência. **Cenário de falha** — Conflito ou execução ativa impede segunda tentativa.
- **Evidência esperada** — Eventos sintéticos e teste de contrato. **Reversão** — Desabilitar a ação de retomada pelo painel e manter o histórico da pergunta e da resposta.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="f3"></a>

### F3 · Controles e biblioteca

<a id="nx-010"></a>

#### NX-010 · Impedir repetição de comandos

- **Objetivo** — Impedir efeitos duplicados. **Justificativa** — Uma resposta perdida não informa se houve execução.
- **Escopo** — Concessão de controle, reserva, execução e recuperação por chave. **Descrição técnica** — Testar concessão de controle com dupla confirmação e revogar a versão anterior. Persistir intenção na API e reserva no PC antes da execução. Reconciliar pelo mesmo ID.
- **Requisitos** — RF06, RF22, RNF02, RNF03, RNF06, RNF07, RNF09. **Regras** — RN02, RN03, RN05. **Casos de uso** — UC01, UC02, UC03, UC04, UC05. **Cenários relacionados** — CA02, CA03.
- **Dependências** — [NX-009](#nx-009). **Agente responsável** — API + conector. **Repositório** — TBF + CON. **Módulos ou arquivos** — intenções, autorização, diário do PC.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Reentregar o mesmo pedido autorizado 100 vezes e perder a primeira confirmação. Registrar uma única execução e devolver o mesmo estado nas duplicatas.
- **Testes necessários** — CT-010 · Duplicação concorrente e falha de transporte. **Cenário de falha** — Mesmo ID com outro conteúdo gera conflito. Início incerto não autoriza repetir.
- **Evidência esperada** — Contador de efeitos, diário e teste concorrente. **Reversão** — Bloquear despacho e reconciliar pendências.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-011"></a>

#### NX-011 · Controlar mixer por sessão

- **Objetivo** — Controlar áudio de um aplicativo. **Justificativa** — Reduzir música sem interromper uma reunião.
- **Escopo** — Sessão de áudio, volume, Foco, mudo e restauração seletiva. **Descrição técnica** — Verificar e adaptar o suporte Linux, descobrir fluxos e atualizar apenas no fim do gesto. Versionar instantâneo de Foco e silêncio com restauração seletiva. Confirmar no inventário qual adaptador Linux é utilizável antes de vincular a interface.
- **Requisitos** — RF07, RF08, RNF03, RNF06, RNF07, RNF14. **Regras** — RN02, RN03, RN04. **Casos de uso** — UC03. **Cenários relacionados** — CA02.
- **Dependências** — [NX-010](#nx-010). **Agente responsável** — Conector + frontend. **Repositório** — TBF + CON. **Módulos ou arquivos** — mixer Linux, Áudio e perfis.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Com dois fluxos em volumes distintos, reduzir um em cinco pontos pelo iPhone. Confirmar a mudança no PC, aplicar Foco e restaurar apenas os fluxos que permaneceram compatíveis.
- **Testes necessários** — CT-011 · Integração com dois fluxos e conferência no notebook. **Cenário de falha** — Se um fluxo for recriado ou alterado externamente, preservar o atual e informar restauração parcial.
- **Evidência esperada** — Teste com áudio isolado e canais recriados. **Reversão** — Desativar mixer e oferecer restauração compatível.
- **Condições de conclusão** — Efeito comprovado no ambiente de teste, autorização conferida e duplicatas descartadas.

<a id="nx-012"></a>

#### NX-012 · Publicar catálogo de diagnósticos

- **Objetivo** — Disponibilizar diagnósticos pelo celular. **Justificativa** — Ações fechadas evitam receber comandos arbitrários.
- **Escopo** — PC, disco, contêineres, volumes, resumo Docker e pods autorizados. **Descrição técnica** — Mapear seis IDs para argumentos fixos. Mostrar prévia, dependência e alvo. Filtrar saídas localmente e resumir status, duração e erro. Permitir apenas executáveis e argumentos definidos no PC, com limite de tempo e tamanho, sem terminal livre.
- **Requisitos** — RF06, RF09, RNF03, RNF04, RNF06, RNF14. **Regras** — RN02, RN03, RN05. **Casos de uso** — UC03, UC04, UC05. **Cenários relacionados** — CA03.
- **Dependências** — [NX-010](#nx-010). **Agente responsável** — Conector + API. **Repositório** — TBF + CON. **Módulos ou arquivos** — catálogo local, ações e histórico.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Permissão de leitura do PC. Confirmar diagnóstico do PC e consultar histórico. Há uma execução, saída limitada e duração observável. Interromper a rede durante o diagnóstico e recuperar a saída pela mesma intenção, com um só processo.
- **Testes necessários** — CT-012 · Teste do catálogo e interrupção durante o processo. **Cenário de falha** — Argumentos livres, contexto não autorizado e ferramenta ausente não iniciam o processo.
- **Evidência esperada** — Teste de catálogo e tempo máximo. **Reversão** — Retirar capacidade por ID.
- **Condições de conclusão** — Efeito comprovado no ambiente de teste, autorização conferida e duplicatas descartadas.

<a id="nx-013"></a>

#### NX-013 · Concentrar avisos e histórico

- **Objetivo** — Consultar um histórico coerente. **Justificativa** — Ler o aviso não comprova recuperação do sistema.
- **Escopo** — Filtros, contadores, leitura, reconhecimento e silêncio com prazo. **Descrição técnica** — Consumir eventos após a confirmação da transação pelo módulo notifications. Registrar leituras e filtros por contexto. Diferenciar reconhecimento do incidente de leitura do aviso.
- **Requisitos** — RF10, RF13, RNF01, RNF04, RNF09, RNF13. **Regras** — RN01, RN07, RN08. **Casos de uso** — UC04, UC06, UC09. **Cenários relacionados** — CA10.
- **Dependências** — [NX-010](#nx-010). **Agente responsável** — API + frontend. **Repositório** — TBF. **Módulos ou arquivos** — notifications e centro de avisos.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Dois alertas e uma execução de teste. Ler um aviso, filtrar e recarregar. O contador persiste e o incidente continua aberto. Ler, reconhecer, silenciar e resolver produzem estados diferentes.
- **Testes necessários** — CT-013 · Integração, reentrega de evento e troca de conta. **Cenário de falha** — Evento entregue duas vezes não duplica o aviso e não aparece para outro dono.
- **Evidência esperada** — Teste de contadores e expurgo. **Reversão** — Interromper consumo e preservar histórico.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-014"></a>

#### NX-014 · Configurar dez teclas

- **Objetivo** — Organizar os dez botões. **Justificativa** — O usuário alterna entre tarefas e estudos.
- **Escopo** — Editar perfis, posição, ação e restauração por dispositivo. **Descrição técnica** — Editar por toque ou teclado em diálogo, mover sem depender de arraste, salvar com versão e restaurar com confirmação. Mostrar estado de recursos ausentes.
- **Requisitos** — RF05, RF11, RF47, RNF01, RNF08, RNF11. **Regras** — RN01, RN02, RN12. **Casos de uso** — UC02, UC10. **Cenários relacionados** — CA01.
- **Dependências** — [NX-009](#nx-009). **Agente responsável** — Frontend. **Repositório** — TBF. **Módulos ou arquivos** — layout, preferências e atalhos.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Layout base em dois clientes. Trocar posição e salvar no primeiro. A nova ordem reaparece depois de recarregar e respeita as capacidades.
- **Testes necessários** — CT-014 · Interação por toque e teclado em dois clientes. **Cenário de falha** — Versão anterior no segundo cliente não sobrescreve o layout.
- **Evidência esperada** — Duas configurações de tela e teste de conflito de versão. **Reversão** — Restaurar configuração anterior.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-051"></a>

#### NX-051 · Distinguir recursos do PC e volumes Docker

- **Objetivo** — Identificar qual recurso pressiona o notebook. **Justificativa** — Uma lista de volumes não informa quantos bytes cada um ocupa.
- **Escopo** — Observação apenas. Consultas pelo mecanismo autorizado do conector. **Descrição técnica** — Exibir histórico de recursos, estado de serviços e indicadores disponíveis de bateria, GPU ou temperatura. Mostrar contêineres, saúde, imagens, redes e volumes apenas de fontes permitidas, sem acesso direto do navegador ao serviço Docker. Separar total Docker, disco do PC e tamanho individual conhecido.
- **Requisitos** — RF03, RF09, RF48, RNF03, RNF05, RNF10, RNF14. **Regras** — RN02, RN05, RN12. **Casos de uso** — UC02, UC04. **Cenários relacionados** — CA01, CA03, CA12.
- **Dependências** — [NX-007](#nx-007), [NX-009](#nx-009), [NX-012](#nx-012). **Agente responsável** — Conector + frontend. **Repositório** — TBF + CON. **Módulos ou arquivos** — Sistema, séries e recursos Docker.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Sem fonte confiável o tamanho é indisponível. Com dados reais, unidade, origem e horário são visíveis. Nenhum botão de limpeza é disponibilizado.
- **Testes necessários** — CT-051 · Teste com provedor limitado, Docker ausente e medição de sobrecarga. **Cenário de falha** — A falta de permissão no Docker não interrompe as métricas locais nem expõe dados privados.
- **Evidência esperada** — Comparação entre saída sanitizada da fonte e painel por unidade. **Reversão** — Ocultar coleta adicional e conservar a telemetria básica.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-027"></a>

#### NX-027 · Importar obra

- **Objetivo** — Adicionar livros e artigos do dispositivo. **Justificativa** — A biblioteca deve evitar cópias da mesma obra.
- **Escopo** — Analisar formato, conteúdo e cota no perfil, sem transmissão. **Descrição técnica** — Avaliar reaproveitamento de study-materials. Gravar só após validação e verificar a identidade do conteúdo dentro do perfil. Documentar a falta de texto em digitalizações e oferecer o PDF original quando possível.
- **Requisitos** — RF26, RNF16, RNF17. **Regras** — RN01, RN14. **Casos de uso** — UC12. **Cenários relacionados** — CA06, CA11.
- **Dependências** — [NX-002](#nx-002), [NX-047](#nx-047). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Leitura, importação e armazenamento local.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Importar duas vezes o mesmo PDF mantém uma obra. Um PDF diferente de mesmo nome permanece separado.
- **Testes necessários** — CT-027 · Integração com PDFs repetidos, protegidos, corrompidos e cota esgotada. **Cenário de falha** — Cota cheia preserva a estante.
- **Evidência esperada** — Teste em navegador com registros antes e depois da recarga. **Reversão** — Desligar a função e preservar registros anteriores.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-028"></a>

#### NX-028 · Organizar a estante

- **Objetivo** — Encontrar e gerenciar obras. **Justificativa** — Acessar o material correto evita perda de notas.
- **Escopo** — Busca, filtros, continuar leitura e exclusão confirmada. **Descrição técnica** — Indexar metadados locais e revelar o efeito da exclusão sobre notas e progresso antes de confirmar.
- **Requisitos** — RF27, RNF08, RNF17. **Regras** — RN01, RN14. **Casos de uso** — UC12. **Cenários relacionados** — CA06.
- **Dependências** — [NX-027](#nx-027). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Leitura e biblioteca.
- **Complexidade** — Pequena. **Esforço estimado** — 4–8 h.
- **Critérios de aceite** — A busca por título abre a obra escolhida. Confirmar a exclusão remove apenas o item selecionado.
- **Testes necessários** — CT-028 · Interface com títulos iguais e cancelamento de exclusão. **Cenário de falha** — Cancelar exclusão mantém a obra.
- **Evidência esperada** — Teste em navegador com registros antes e depois da recarga. **Reversão** — Desligar a função e preservar registros anteriores.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-029"></a>

#### NX-029 · Leitor adaptável

- **Objetivo** — Ler e pesquisar pelo celular. **Justificativa** — Um leitor precisa funcionar mesmo sem camada de texto.
- **Escopo** — Páginas, sumário, busca, zoom, fonte no texto, modos original, sépia e noite. **Descrição técnica** — Manter número da página na troca entre visualizações. Explicitar quando busca, fonte ou texto não estiverem disponíveis.
- **Requisitos** — RF28, RNF08, RNF16. **Regras** — RN14. **Casos de uso** — UC13. **Cenários relacionados** — CA06, CA12.
- **Dependências** — [NX-028](#nx-028). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Leitura, PDF e texto.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Alternar PDF e texto na página 3 preserva a página. A leitura local usa zero chamadas de modelo.
- **Testes necessários** — CT-029 · Teste visual com PDF textual e digitalizado. **Cenário de falha** — Digitalização sem texto continua visível em PDF.
- **Evidência esperada** — Teste em navegador com registros antes e depois da recarga. **Reversão** — Desligar a função e preservar registros anteriores.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-030"></a>

#### NX-030 · Notas e continuidade

- **Objetivo** — Retomar a página e as notas salvas. **Justificativa** — Títulos iguais não identificam a mesma versão.
- **Escopo** — Editar, excluir, marcar e salvar por perfil, obra, versão e página. **Descrição técnica** — Persistir página e notas na pausa e saída. Proteger contra gravação atrasada e reabrir pela identidade da versão.
- **Requisitos** — RF29, RNF16, RNF17. **Regras** — RN01, RN14. **Casos de uso** — UC13. **Cenários relacionados** — CA06, CA11.
- **Dependências** — [NX-029](#nx-029). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Leitura, caderno e posição.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Anotar e marcar a página 3, fechar e abrir novamente preserva nota e posição. Repetir na página 15 de uma obra longa.
- **Testes necessários** — CT-030 · Recarga com anotações e teste cruzado de versão. **Cenário de falha** — Outra obra de mesmo título não herda notas.
- **Evidência esperada** — Teste em navegador com registros antes e depois da recarga. **Reversão** — Desligar a função e preservar registros anteriores.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-037"></a>

#### NX-037 · Organizar a biblioteca de vídeos

- **Objetivo** — Encontrar a próxima aula sem perder histórico. **Justificativa** — Bibliotecas maiores exigem ordenação e filtros.
- **Escopo** — Curadoria local e navegação entre aulas. **Descrição técnica** — Incluir miniatura, duração, continuar assistindo, pesquisa, categoria, tags, título e descrição. Manter favoritos, fila para depois, playlists ordenadas, histórico e preferência de reprodução seguinte.
- **Requisitos** — RF37, RNF08, RNF16, RNF17. **Regras** — RN14. **Casos de uso** — UC15, UC16. **Cenários relacionados** — CA07.
- **Dependências** — [NX-035](#nx-035). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Vídeos, pesquisa e playlists.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Reordenar a lista, editar o título e reabrir preserva a posição. Excluir pede confirmação sobre notas e progresso.
- **Testes necessários** — CT-037 · Interface, persistência e exclusão com cancelamento. **Cenário de falha** — Remover a aula de uma playlist não apaga o arquivo. Uma aula ausente não interrompe a navegação.
- **Evidência esperada** — Capturas dos filtros e histórico antes e depois da recarga. **Reversão** — Voltar à lista básica e conservar as associações.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-039"></a>

#### NX-039 · Combinar vídeos, PDFs e exercícios em trilhas

- **Objetivo** — Seguir uma sequência com materiais distintos. **Justificativa** — Uma trilha conecta teoria, prática e revisão.
- **Escopo** — Relações entre materiais, etapas e afazeres. **Descrição técnica** — Reaproveitar os contratos verificados de course-library e study-materials. Referenciar a mesma obra em várias trilhas. Criar etapas de vídeo, leitura, exercício e revisão com metas em tempo ou páginas.
- **Requisitos** — RF36, RF39, RNF15, RNF16, RNF17. **Regras** — RN13, RN14, RN15. **Casos de uso** — UC17, UC18. **Cenários relacionados** — CA05, CA06, CA08.
- **Dependências** — [NX-030](#nx-030), [NX-036](#nx-036). **Agente responsável** — Frontend + domínio. **Repositório** — TBF. **Módulos ou arquivos** — learning, Hoje, Leitura e Vídeos.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Uma trilha abre o PDF correto, a aula e o exercício pelo Hoje. Reordenar ou retirar uma etapa preserva notas e arquivos.
- **Testes necessários** — CT-039 · Teste de uma trilha local de ponta a ponta. **Cenário de falha** — Uma referência quebrada preserva as demais etapas e permite substituir somente o vínculo.
- **Evidência esperada** — Roteiro e resultados das três aberturas pelo mesmo perfil. **Reversão** — Desligar a navegação encadeada e conservar as etapas.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-040"></a>

#### NX-040 · Contar tempo de estudo e cobertura

- **Objetivo** — Separar tempo ativo de avanço no conteúdo. **Justificativa** — Saltar ao fim ou deixar uma aba parada distorce o progresso.
- **Escopo** — Estados aberto, parcial e concluído, metas e histórico. **Descrição técnica** — Unir intervalos ativos do mesmo perfil. Medir tempo real separadamente de páginas e trechos únicos, tratar repetição e velocidade. Exibir evolução semanal e mensal e registrar conclusão manual como tal.
- **Requisitos** — RF40, RNF15, RNF22. **Regras** — RN13, RN15. **Casos de uso** — UC18. **Cenários relacionados** — CA05, CA07.
- **Dependências** — [NX-039](#nx-039). **Agente responsável** — Domínio + QA. **Repositório** — TBF. **Módulos ou arquivos** — learning, sessões e relatórios.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Dois intervalos ativos de 10 minutos com 4 minutos de sobreposição totalizam 16. Pausa e salto não somam tempo. Meta maior que a aula permanece parcial.
- **Testes necessários** — CT-040 · Unidade com relógio controlado e teste em duas abas. **Cenário de falha** — Sessão repetida, ordem invertida ou fechamento abrupto não dobra o resultado nem cria duração ilimitada.
- **Evidência esperada** — Conjunto de intervalos sintéticos, horas e cobertura calculadas. **Reversão** — Ocultar agregados, preservar os eventos e permitir recálculo.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-050"></a>

#### NX-050 · Homologar Leitura e trilhas locais

- **Objetivo** — Verificar a experiência de estudo combinada sem sincronização. **Justificativa** — O acervo local deve continuar útil com o notebook desligado.
- **Escopo** — Regressão de biblioteca, leitura e trilhas sem serviço externo. **Descrição técnica** — Alternar vídeo, PDF e exercício pelo Hoje. Fechar o leitor na página 15 e testar abertura após suspensão, conflitos locais e alerta de armazenamento. Medir transmissão de arquivos e uso de IA por atividade.
- **Requisitos** — RF26, RF28, RF29, RF39, RF40, RNF08, RNF12, RNF16, RNF17, RNF20, RNF22. **Regras** — RN13, RN14, RN15, RN17. **Casos de uso** — UC12, UC13, UC18. **Cenários relacionados** — CA05, CA06, CA07, CA11, CA12.
- **Dependências** — [NX-040](#nx-040), [NX-048](#nx-048). **Agente responsável** — QA + proprietário. **Repositório** — TBF. **Módulos ou arquivos** — Safari, desktop, Leitura e trilhas.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Nota e página 15 persistem, a meta não é duplicada e o modo local mantém zero transferências de material e zero tokens de IA.
- **Testes necessários** — CT-050 · Ponta a ponta no iPhone e no desktop com armazenamento restrito. **Cenário de falha** — Um PDF protegido, digitalizado ou corrompido não apaga a estante. Informar o impacto de limpar os dados do navegador.
- **Evidência esperada** — Registro das páginas e metas, tráfego e alertas de perda de dados antes da limpeza. **Reversão** — Voltar a uma visualização compatível sem migrar ou apagar o acervo.
- **Condições de conclusão** — Evidência física registrada, com dispositivo, sistema, versão e resultado.

<a id="f4"></a>

### F4 · Incidentes e sincronização

<a id="nx-015"></a>

#### NX-015 · Detectar falhas sem tela aberta

- **Objetivo** — Detectar falhas sem depender da aba aberta. **Justificativa** — O iPhone é apenas um consumidor dos alertas.
- **Escopo** — Limiares, janela, pausa e prova de recuperação. **Descrição técnica** — Tirar a avaliação de limite da aba. Persistir janela, pausa e episódio. Registrar início e recuperação no PC e sincronizar com a API após reconexão.
- **Requisitos** — RF10, RF12, RF13, RNF05, RNF07, RNF09, RNF10, RNF20. **Regras** — RN06, RN07, RN08, RN09, RN12. **Casos de uso** — UC04, UC06, UC09. **Cenários relacionados** — CA10, CA12.
- **Dependências** — [NX-007](#nx-007), [NX-013](#nx-013). **Agente responsável** — Conector + domínio. **Repositório** — TBF + CON. **Módulos ou arquivos** — monitor local, incidentes e notificações.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Limite de 90% e tela apagada. Reproduzir 91, 92, 93, 95, 88, 86 e 91 por cento. Abre uma vez na terceira amostra e resolve em 86, sem acionar IA. Contabilizar zero chamadas de IA no monitoramento sem investigação.
- **Testes necessários** — CT-015 · Relógio controlado com amostras consecutivas e lacunas. **Cenário de falha** — Uma lacuna quebra a sequência. Valor de 87 não rearma e repetição não cria segundo incidente.
- **Evidência esperada** — Relógio simulado e histórico sem navegador. **Reversão** — Pausar regra e preservar episódio.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-016"></a>

#### NX-016 · Correlacionar Grafana e cluster

- **Objetivo** — Relacionar alertas ao serviço afetado. **Justificativa** — Alertas repetidos podem pertencer ao mesmo incidente.
- **Escopo** — Consulta autorizada de recursos e eventos do ambiente selecionado. **Descrição técnica** — Validar assinatura e tempo do webhook. Mapear ambiente, cluster e namespace permitidos. Consultar condições, eventos e trechos filtrados com identidade de leitura.
- **Requisitos** — RF09, RF13, RF14, RNF01, RNF02, RNF03, RNF04. **Regras** — RN01, RN02, RN06, RN07. **Casos de uso** — UC04, UC06, UC09. **Cenários relacionados** — CA10, CA11.
- **Dependências** — [NX-012](#nx-012), [NX-015](#nx-015). **Agente responsável** — Infra + API. **Repositório** — TBF + CON. **Módulos ou arquivos** — adaptadores Grafana e Kubernetes.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Alerta de teste e pod com reinícios no ambiente piloto. Receber o mesmo alerta duas vezes e a recuperação correspondente. Há um incidente com namespace, revisão e contagem de reinícios, depois resolvido.
- **Testes necessários** — CT-016 · Contrato de eventos e autorização no ambiente de teste. **Cenário de falha** — Assinatura inválida, replay vencido ou namespace vizinho é negado.
- **Evidência esperada** — Fixture Grafana e teste de permissão no cluster de teste. **Reversão** — Remover fonte e revogar identidade de leitura.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-017"></a>

#### NX-017 · Solicitar diagnóstico ao NOUS

- **Objetivo** — Acionar investigação autorizada. **Justificativa** — A análise deve ter evidência mínima e custo limitado.
- **Escopo** — Solicitação, parecer com confiança e vínculo com a demanda. **Descrição técnica** — Reservar requestId e orçamento, verificar projeto, deduplicar demanda, vincular Trello pela rotina existente e enviar ao papel de leitura. Projetar resultado estruturado.
- **Requisitos** — RF13, RF15, RF16, RNF01, RNF03, RNF04, RNF07, RNF09, RNF10. **Regras** — RN01, RN07, RN09, RN10. **Casos de uso** — UC05, UC06, UC07, UC09. **Cenários relacionados** — CA10, CA12.
- **Dependências** — [NX-008](#nx-008), [NX-015](#nx-015). **Agente responsável** — NOUS + API. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — incidentes, assistant e integração NOUS.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Incidente persistente autorizado com cota. Disparar regra e toque manual concorrentes. Uma demanda e um cartão aplicável produzem evidências, hipótese e confiança. Reproduzir falha, emitir um aviso e correlacionar uma única investigação autorizada.
- **Testes necessários** — CT-017 · Integração com provedor de teste e contador de chamadas. **Cenário de falha** — Sem conta, cota ou permissão, não chamar o modelo. Falha do Trello segue a política vigente.
- **Evidência esperada** — Rastro incidente, demanda, cartão e custo. **Reversão** — Bloquear novos pedidos e reconciliar os aceitos.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-018"></a>

#### NX-018 · Controlar tarefas do NOUS

- **Objetivo** — Gerenciar o trabalho pelo painel. **Justificativa** — A interface deve reconhecer o estado informado pelo executor.
- **Escopo** — Pausar, retomar e cancelar quando a política e o executor permitirem. **Descrição técnica** — Carregar capacidades da execução real. Enviar pausa, retomada e cancelamento pelo caso de uso nativo com versão. Mostrar pendência até o retorno.
- **Requisitos** — RF04, RF06, RF16, RF17, RNF01, RNF03, RNF07, RNF09. **Regras** — RN02, RN03, RN10. **Casos de uso** — UC03, UC04, UC05, UC07. **Cenários relacionados** — CA04.
- **Dependências** — [NX-010](#nx-010), [NX-017](#nx-017), [NX-032](#nx-032). **Agente responsável** — NOUS + frontend. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — Agentes, ações de execução e confirmação.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Execução de teste pausável. Pedir pausa, obter confirmação, retomar e confirmar cancelamento. Cada mudança confirmada coincide com o estado do NOUS.
- **Testes necessários** — CT-018 · Contrato de controle com conflito de versão e operação já encerrada. **Cenário de falha** — Se já terminou ou não admite pausa, recarregar estado sem matar processos.
- **Evidência esperada** — Sequência de versões e rejeições. **Reversão** — Retirar controles e manter consulta.
- **Condições de conclusão** — Efeito comprovado no ambiente de teste, autorização conferida e duplicatas descartadas.

<a id="nx-019"></a>

#### NX-019 · Vincular aprovação ao plano

- **Objetivo** — Conferir o escopo antes de agir. **Justificativa** — Decisões antigas podem se referir a outro plano.
- **Escopo** — Identificação do plano e encaminhamento de decisões ao fluxo vigente. **Descrição técnica** — Associar conta, plano, revisão base, ações, destino e prazo. Encaminhar ao canal nativo e projetar apenas decisão verificada.
- **Requisitos** — RF18, RNF01, RNF03, RNF07, RNF09. **Regras** — RN01, RN10, RN11. **Casos de uso** — UC08. **Cenários relacionados** — CA04, CA10.
- **Dependências** — [NX-017](#nx-017). **Agente responsável** — NOUS + política. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — aprovações e histórico da demanda.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Plano v1 com permissão de trabalho local. Aprovar no canal autorizado e consultar pelo quiosque. A decisão vale uma vez para o escopo exato e fica auditada.
- **Testes necessários** — CT-019 · Integração com aprovações vencidas e reapresentadas. **Cenário de falha** — Plano v2, prazo vencido, outra conta ou clique em notificação não liberam execução.
- **Evidência esperada** — Testes de mudança de escopo e expiração. **Reversão** — Invalidar decisões pendentes.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-020"></a>

#### NX-020 · Produzir correção revisável

- **Objetivo** — Inspecionar uma correção proposta. **Justificativa** — Autorizar uma investigação não implica editar ou publicar.
- **Escopo** — Vincular correção isolada, testes e PR explicitamente autorizado. **Descrição técnica** — Criar área isolada no repositório permitido. Reproduzir falha com teste, corrigir, revisar e registrar diff. Revalidar autorização distinta para push e abertura de PR.
- **Requisitos** — RF18, RF19, RNF01, RNF03, RNF04, RNF07, RNF09. **Regras** — RN02, RN10, RN11. **Casos de uso** — UC08. **Cenários relacionados** — CA10.
- **Dependências** — [NX-019](#nx-019). **Agente responsável** — Desenvolvimento + revisão. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — integração de entregas, revisão e PR.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Em repositório descartável, simular perda de resposta na criação de PR. Vincular uma branch e um único PR simulado, sem publicar ou fazer merge.
- **Testes necessários** — CT-020 · Simulação em projeto descartável sem publicação externa. **Cenário de falha** — Teste falho, base alterada ou ausência de autorização bloqueia publicação.
- **Evidência esperada** — Diff, execução dos testes e link de teste verificado. **Reversão** — Suspender publicação e manter trabalho local para revisão.
- **Condições de conclusão** — Efeito comprovado no ambiente de teste, autorização conferida e duplicatas descartadas.

<a id="nx-041"></a>

#### NX-041 · Escolher e preparar o armazenamento privado

- **Objetivo** — Separar a biblioteca sincronizada da biblioteca apenas local. **Justificativa** — Uma aula grande não deve esgotar memória ou expor o acervo.
- **Escopo** — Escolha técnica e contrato privado. Contratação exige decisão separada. **Descrição técnica** — Verificar o limite vigente em study-materials e alternativas para 10, 100 e 500 GB. Comparar navegador, notebook, servidor pessoal, objetos privados e híbrido. Considerar tráfego, backup, disponibilidade e retenção. Ensaiar o contrato escolhido com armazenamento de teste.
- **Requisitos** — RF41, RNF01, RNF04, RNF12, RNF13, RNF23. **Regras** — RN01, RN14, RN17. **Casos de uso** — UC19. **Cenários relacionados** — CA11.
- **Dependências** — [NX-027](#nx-027), [NX-033](#nx-033). **Agente responsável** — Backend + dados. **Repositório** — TBF. **Módulos ou arquivos** — learning, catálogo de objetos e cotas.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — ADR registra data, preços ou lacunas, conta, decisão e comportamento com PC desligado. O teste armazena os bytes em área privada e a referência versionada no catálogo.
- **Testes necessários** — CT-041 · Integração do catálogo com dois perfis e backend de teste. **Cenário de falha** — Falha de gravação não publica a obra como pronta nem deixa bytes em pasta pública.
- **Evidência esperada** — Quadro de custos e log de persistência sem conteúdo pessoal. **Reversão** — Desligar o destino remoto, manter o perfil local e preservar objetos válidos.
- **Condições de conclusão** — Decisão documentada, exemplos verificados e limitações registradas.

<a id="nx-042"></a>

#### NX-042 · Retomar transferências e servir trechos

- **Objetivo** — Transferir aulas grandes com uso limitado de memória. **Justificativa** — Uma interrupção não deve exigir recomeçar a transferência inteira.
- **Escopo** — Upload autorizado, integridade, limpeza e reprodução parcial. **Descrição técnica** — Reservar cota, gravar em partes, validar integridade e codec real, finalizar uma única vez e remover sessões incompletas expiradas. Atender HTTP Range após autenticação por obra e versão.
- **Requisitos** — RF42, RNF01, RNF07, RNF23. **Regras** — RN01, RN14, RN17. **Casos de uso** — UC19. **Cenários relacionados** — CA08, CA09, CA11.
- **Dependências** — [NX-041](#nx-041). **Agente responsável** — Backend + frontend. **Repositório** — TBF. **Módulos ou arquivos** — API de arquivos, envio e reprodução HTTP.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Após uma queda, somente partes ausentes são reenviadas. Intervalo válido retorna 206 com bytes corretos e intervalo impossível retorna 416. A reprodução permite buscar um instante sem baixar tudo.
- **Testes necessários** — CT-042 · Integração com rede interrompida, leituras parciais e medições de memória. **Cenário de falha** — Parte inválida, cancelamento ou cota cheia impedem publicação e preservam o material anterior.
- **Evidência esperada** — Registro de intervalos, bytes, status, pico de memória e limpeza de temporários. **Reversão** — Bloquear novos envios e manter versões completas em leitura.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-043"></a>

#### NX-043 · Sincronizar progresso, notas e agenda

- **Objetivo** — Continuar no iPhone o estudo iniciado no computador. **Justificativa** — Uma revisão antiga pode apagar um retorno intencional.
- **Escopo** — Acesso entre dispositivos com autorização e controle de concorrência. **Descrição técnica** — Definir autoridade de obra, versão, posição, notas e afazeres. Sincronizar apenas por opção do dono, usar versão esperada e reconciliar pendências. Tratar exclusão, migração local e conflitos explícitos.
- **Requisitos** — RF43, RNF01, RNF07, RNF12, RNF15, RNF24. **Regras** — RN13, RN14, RN15, RN17. **Casos de uso** — UC19. **Cenários relacionados** — CA05, CA06, CA07, CA11.
- **Dependências** — [NX-040](#nx-040), [NX-042](#nx-042). **Agente responsável** — Backend + frontend. **Repositório** — TBF. **Módulos ou arquivos** — learning, work pessoal e sincronização.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Pausar no PC e retomar no telefone. Voltar voluntariamente e sincronizar. Um cliente antigo não sobrescreve a revisão nova. Material exclusivamente local permanece no dispositivo.
- **Testes necessários** — CT-043 · Dois clientes com alternância de rede e versões fora de ordem. **Cenário de falha** — Revogação interrompe novas leituras. Edição concorrente não perde nota nem restaura item excluído em silêncio.
- **Evidência esperada** — Histórico de versões dos dois clientes e teste de exclusão. **Reversão** — Desligar sincronização, reter alterações locais e reconciliar versões antes de retomar.
- **Condições de conclusão** — Critério demonstrado, cenário de falha testado e evidência vinculada à revisão.

<a id="nx-049"></a>

#### NX-049 · Comprovar isolamento e recuperação do acervo remoto

- **Objetivo** — Comprovar limites por conta, dispositivo e agente. **Justificativa** — A filtragem da interface não demonstra isolamento dos arquivos.
- **Escopo** — Teste de isolamento, revogação, restauração e limites do executor. **Descrição técnica** — Usar duas contas sintéticas, um dispositivo revogado e um agente com escopo controlado. Avaliar leitura por API, partes, URLs, referências, metadados, índices e acesso direto permitido ao executor. Restaurar acervo em ambiente isolado.
- **Requisitos** — RF41, RF42, RF43, RNF01, RNF03, RNF04, RNF12, RNF17, RNF23, RNF24. **Regras** — RN01, RN02, RN14, RN17. **Casos de uso** — UC19. **Cenários relacionados** — CA11.
- **Dependências** — [NX-043](#nx-043). **Agente responsável** — QA + segurança + dados. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — biblioteca remota, permissões, arquivos e recuperação.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Nenhuma leitura cruzada é possível. Restaurar obras e vínculos verificados sem reativar acessos revogados. Resultados inconclusivos bloqueiam a integração afetada.
- **Testes necessários** — CT-049 · Testes negativos por identidade e comparação de integridade após recuperação. **Cenário de falha** — Se o isolamento direto não puder ser demonstrado, manter a ingestão correspondente desligada e documentar a lacuna.
- **Evidência esperada** — Matriz de negativas por identidade e relatório de restauração sem arquivos reais. **Reversão** — Desligar integrações remotas e manter a recuperação em área restrita.
- **Condições de conclusão** — Relatório de ensaio revisado e recuperação demonstrada sem perda indevida.

<a id="f5"></a>

### F5 · Integração e recuperação

<a id="nx-023"></a>

#### NX-023 · Ensaiar perda e recuperação

- **Objetivo** — Provar recuperação do conjunto operacional. **Justificativa** — Reiniciar durante uma ação pode duplicar um efeito.
- **Escopo** — Resiliência, desempenho, retenção e restauração em isolamento. **Descrição técnica** — Executar matriz no aparelho e PC, medir desempenho, derrubar canal, reiniciar conector, restaurar banco isolado e testar expurgo. Testar cada opcional separadamente antes de habilitá-lo.
- **Requisitos** — RF02, RF06, RF13, RF22, RF30, RNF05, RNF06, RNF07, RNF08, RNF10, RNF12, RNF13, RNF14. **Regras** — RN02, RN03, RN06, RN12. **Casos de uso** — UC01, UC02, UC03, UC04, UC05, UC06, UC09. **Cenários relacionados** — CA01, CA02, CA03, CA04, CA10, CA11, CA12.
- **Dependências** — [NX-011](#nx-011), [NX-012](#nx-012), [NX-014](#nx-014), [NX-016](#nx-016), [NX-018](#nx-018), [NX-020](#nx-020), [NX-032](#nx-032), [NX-051](#nx-051). **Agente responsável** — QA + operações. **Repositório** — TBF + CON. **Módulos ou arquivos** — QA, backup, restauração e auditoria.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Ambiente piloto com dados fictícios e versões registradas. Operar por 24 h e restaurar cópia após queda. Metas atendidas ou desvios aceitos por escrito, sem efeito repetido ou perda silenciosa.
- **Testes necessários** — CT-023 · Ensaio prolongado, recuperação e auditoria. **Cenário de falha** — Estado incerto após restore congela controle e exige reconciliação.
- **Evidência esperada** — Tempos p95, consumo, RPO e RTO medidos. **Reversão** — Retornar à versão estável com efeitos desligados.
- **Condições de conclusão** — Relatório de ensaio revisado e recuperação demonstrada sem perda indevida.

<a id="nx-024"></a>

#### NX-024 · Ensaiar a liberação por capacidade

- **Objetivo** — Preparar ativação reversível. **Justificativa** — Separar consulta de controle reduz o alcance de falhas.
- **Escopo** — Ensaiar ativação por capacidade e rollback fora de produção. **Descrição técnica** — Preparar verificações de CI, exportação estática, migração compatível e chaves por dono. Ensaiar habilitação limitada, verificar a saúde e voltar à versão anterior em ambiente de teste.
- **Requisitos** — RF22, RNF01, RNF03, RNF09, RNF11, RNF12. **Regras** — RN02, RN11, RN12. **Casos de uso** — UC01, UC02, UC05. **Cenários relacionados** — CA01, CA03, CA10.
- **Dependências** — [NX-023](#nx-023). **Agente responsável** — Operações + proprietário. **Repositório** — TBF. **Módulos ou arquivos** — entrega, configuração e verificações de saúde.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Build aprovado e backup restaurável. Ativar uma capacidade de teste e simular falha de saúde. Versão anterior volta a consultar sem perder histórico nem reexecutar demandas.
- **Testes necessários** — CT-024 · Ensaio de falha de saúde e reversão. **Cenário de falha** — Não ativar opcionais sem seus testes nem publicar com incidente crítico aberto.
- **Evidência esperada** — Registro de versão, decisão e exercício de reversão. **Reversão** — Desativar efeitos, drenar e retornar imagem anterior.
- **Condições de conclusão** — Relatório de ensaio revisado e recuperação demonstrada sem perda indevida.

<a id="nx-044"></a>

#### NX-044 · Receber uma aula pessoal via WhatsApp

- **Objetivo** — Receber o material e sua legenda com segurança. **Justificativa** — Uma mensagem pode chegar por diferentes formatos ou ser reenviada.
- **Escopo** — Entrada autorizada e persistência sem envio ao Trello ou a modelos. **Descrição técnica** — Validar contrato público de entrada no NOUS, incluindo vídeo, anexo de vídeo, PDF, legenda e citação. Conferir remetente, conta, limites, formato e finalidade. Associar evento e versão antes de disponibilizar. Nenhum conteúdo do arquivo concede permissão.
- **Requisitos** — RF44, RNF01, RNF04, RNF07, RNF23, RNF25. **Regras** — RN01, RN14, RN16, RN17. **Casos de uso** — UC20. **Cenários relacionados** — CA08, CA09, CA11.
- **Dependências** — [NX-043](#nx-043), [NX-049](#nx-049). **Agente responsável** — Integração + QA. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — ingestão pessoal, integração NOUS e biblioteca.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — O arquivo autorizado aparece na conta correta uma vez, com legenda preservada. Entrada acima do limite recebe alternativa autenticada. A ingestão profissional continua desligada.
- **Testes necessários** — CT-044 · Contrato do adaptador com dados fictícios e teste de idempotência. **Cenário de falha** — Se o contrato não existir, registrar dependência externa. Remetente indevido ou formato inválido não gera material nem encaminhamento.
- **Evidência esperada** — IDs correlacionados e estados de recebimento com dados mascarados. **Reversão** — Suspender novas entradas, preservar versões confirmadas e registrar eventos pendentes.
- **Condições de conclusão** — Efeito comprovado no ambiente de teste, autorização conferida e duplicatas descartadas.

<a id="nx-045"></a>

#### NX-045 · Ligar a mensagem à trilha e ao Hoje

- **Objetivo** — Concluir pelo WhatsApp o agendamento da aula. **Justificativa** — A mensagem pode ter sido salva antes da falha na agenda.
- **Escopo** — Composição da intenção, correlação de resposta e recuperação por etapa. **Descrição técnica** — Resolver amanhã pela data de recebimento no fuso do usuário. Vincular ao PDF e à trilha selecionados. Se houver ambiguidade, perguntar só o vínculo pendente. Guardar resposta por conta e intenção. Retomar somente etapas incompletas.
- **Requisitos** — RF36, RF39, RF44, RF45, RNF07, RNF15, RNF18, RNF25. **Regras** — RN13, RN16. **Casos de uso** — UC17, UC20. **Cenários relacionados** — CA08, CA09.
- **Dependências** — [NX-044](#nx-044). **Agente responsável** — Integração + domínio. **Repositório** — TBF · NOUS via contrato. **Módulos ou arquivos** — Hoje, trilhas e retomada de intenção.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Para Redes, PDF de DNS e 20 minutos amanhã às 19h, repetir o mesmo evento após falha da agenda termina com uma obra, um vínculo de cada tipo solicitado e um afazer. Novo pedido de estudo reutiliza a obra.
- **Testes necessários** — CT-045 · Integração com duplicata, passagem da meia-noite e resposta tardia. **Cenário de falha** — Com dois PDFs plausíveis, não escolher por aproximação. Após falha parcial, informar o que já existe sem duplicar etapas.
- **Evidência esperada** — Sequência de eventos e contagens por etapa antes e depois da repetição. **Reversão** — Interromper novas intenções e preservar materiais, vínculos válidos e pendências.
- **Condições de conclusão** — Efeito comprovado no ambiente de teste, autorização conferida e duplicatas descartadas.

<a id="f6"></a>

### F6 · Opções fora do núcleo

<a id="nx-021"></a>

#### NX-021 · Sinalizar no ESP32 opcional

- **Objetivo** — Exibir gravidade em um sinal físico. **Justificativa** — Um sinal local pode chamar atenção sem divulgar detalhes.
- **Escopo** — Protocolo mínimo de sinal e perda de conexão. **Descrição técnica** — Enviar apenas severidade agregada, sequência e validade por ligação local pareada. Definir sinal distinto para dados vencidos.
- **Requisitos** — RF20, RNF02, RNF04, RNF14. **Regras** — RN01, RN02, RN07. **Casos de uso** — UC09. **Cenários relacionados** — CA10.
- **Dependências** — [NX-015](#nx-015). **Agente responsável** — Hardware + conector. **Repositório** — TBF + CON. **Módulos ou arquivos** — adaptador opcional de hardware.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — ESP32 de teste habilitado. Abrir P1, reconhecer e simular desconexão. O sinal acompanha o estado e indica indisponibilidade ao vencer.
- **Testes necessários** — CT-021 · Simulador e, se disponível, equipamento de teste. **Cenário de falha** — Dispositivo ausente não bloqueia avisos nem recebe nomes de projetos.
- **Evidência esperada** — Log serial sanitizado ou simulação identificada. **Reversão** — Desligar canal e limpar sinal.
- **Condições de conclusão** — Somente se selecionada em revisão própria, com prova da capacidade e desativação segura.

<a id="nx-022"></a>

#### NX-022 · Escalar P1 por canal consentido

- **Objetivo** — Escalar P1 persistente com consentimento. **Justificativa** — Evita ligações repetidas e gastos sem controle.
- **Escopo** — Push e contato externo opcional com prazo, destinatário e limite. **Descrição técnica** — Registrar opt-in, horário e destinatário verificado. Usar relógio do servidor para reavaliar P1. Deduplicar por etapa e respeitar custos.
- **Requisitos** — RF10, RF13, RF21, RNF02, RNF04, RNF07, RNF09. **Regras** — RN07, RN08, RN09. **Casos de uso** — UC04, UC06, UC09. **Cenários relacionados** — CA10.
- **Dependências** — [NX-013](#nx-013), [NX-015](#nx-015). **Agente responsável** — Notificações + API. **Repositório** — TBF. **Módulos ou arquivos** — notifications e escalonamento.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — P1 persistente e provedor simulado com consentimento. Avançar relógio até a janela de escalonamento. Uma tentativa por etapa elegível, com registro de entrega ou falha.
- **Testes necessários** — CT-022 · Relógio controlado e destinos simulados. **Cenário de falha** — Reconhecimento, revogação, resolução ou limite de gasto bloqueiam a próxima etapa.
- **Evidência esperada** — Teste com relógio falso sem contato real. **Reversão** — Revogar assinatura e cancelar pendências.
- **Condições de conclusão** — Somente se selecionada em revisão própria, com prova da capacidade e desativação segura.

<a id="nx-038"></a>

#### NX-038 · Adicionar links de provedores externos

- **Objetivo** — Estudar por link autorizado. **Justificativa** — Provedores externos têm capacidades e regras próprias.
- **Escopo** — Link e reprodução externa sem extração de arquivos. **Descrição técnica** — Usar o player oficial quando permitido ou abrir a origem após ação explícita. Mostrar se o provedor permite retomada, controle, legendas e marcação.
- **Requisitos** — RF38, RNF04, RNF14, RNF20. **Regras** — RN14, RN17. **Casos de uso** — UC15, UC16. **Cenários relacionados** — CA07, CA11.
- **Dependências** — [NX-037](#nx-037). **Agente responsável** — Frontend + QA. **Repositório** — TBF. **Módulos ou arquivos** — Vídeos e provedores.
- **Complexidade** — Média. **Esforço estimado** — 8–16 h.
- **Critérios de aceite** — Um link compatível abre na origem correta. Recursos ausentes ficam identificados e o arquivo local nunca é anexado à solicitação.
- **Testes necessários** — CT-038 · Teste por provedor com respostas simuladas e verificação de rede. **Cenário de falha** — URL inválida ou conteúdo privado não dispara download nem gera histórico fictício.
- **Evidência esperada** — Matriz de capacidades documentada por provedor. **Reversão** — Desabilitar o player externo e manter o link salvo.
- **Condições de conclusão** — Somente se selecionada em revisão própria, com prova da capacidade e desativação segura.

<a id="nx-046"></a>

#### NX-046 · Oferecer estudo assistido sob demanda

- **Objetivo** — Responder com fonte e instante verificáveis. **Justificativa** — Uma resposta sem acesso ao trecho pode induzir ao erro.
- **Escopo** — Primeira pergunta com referência. Sem contratação ou RAG obrigatório. **Descrição técnica** — Comparar leitura seletiva, transcrição local ou sob demanda e indexação. Ensaiar pergunta por instante com trecho autorizado, orçamento e citação. Planejar capítulos, resumos, flashcards, exercícios, revisões e grafo como extensões separadas.
- **Requisitos** — RF46, RNF04, RNF10, RNF20. **Regras** — RN09, RN17. **Casos de uso** — UC21. **Cenários relacionados** — CA11, CA12.
- **Dependências** — [NX-040](#nx-040), [NX-050](#nx-050). **Agente responsável** — Assistant + QA. **Repositório** — TBF. **Módulos ou arquivos** — assistant, referências e consentimento.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Com referência disponível, citar a obra e o instante. Sem fonte, explicitar a lacuna. Abrir ou reproduzir a aula não chama o modelo.
- **Testes necessários** — CT-046 · Provedor simulado, consentimento revogado e contador de tokens. **Cenário de falha** — Cota esgotada ou obra não autorizada bloqueia a chamada sem afetar a biblioteca.
- **Evidência esperada** — Rastro filtrado da autorização e dos trechos de teste utilizados. **Reversão** — Desativar a função e respeitar a política de remoção de derivados.
- **Condições de conclusão** — Somente se selecionada em revisão própria, com prova da capacidade e desativação segura.

<a id="nx-052"></a>

#### NX-052 · Validar áudio e consultas no Windows

- **Objetivo** — Estender o controle aos ambientes Windows escolhidos. **Justificativa** — Os fluxos de áudio e os comandos dependem do sistema operacional.
- **Escopo** — Extensão condicionada à disponibilidade de ambiente Windows. **Descrição técnica** — Avaliar adaptador nativo de áudio por sessão, catálogo local e capacidades. Reutilizar o mesmo contrato de comandos e verificar separadamente cada recurso disponível.
- **Requisitos** — RF07, RF08, RF09, RNF03, RNF06, RNF14. **Regras** — RN02, RN03, RN04, RN05. **Casos de uso** — UC03, UC04. **Cenários relacionados** — CA02, CA03.
- **Dependências** — [NX-011](#nx-011), [NX-012](#nx-012). **Agente responsável** — Conector + QA. **Repositório** — TBF + CON. **Módulos ou arquivos** — adaptadores Windows e matriz de compatibilidade.
- **Complexidade** — Grande. **Esforço estimado** — 16–32 h.
- **Critérios de aceite** — Em máquina Windows de teste, confirmar ajuste e consulta ou registrar por capacidade o impedimento reproduzível. Um recurso sem prova permanece desabilitado.
- **Testes necessários** — CT-052 · Teste específico de Windows e regressão do adaptador Linux. **Cenário de falha** — Uma sessão destruída durante o ajuste não transfere o efeito para outra sessão.
- **Evidência esperada** — Versão do sistema, ambiente, resultados por capacidade e comparação com o contrato. **Reversão** — Desabilitar somente o adaptador Windows afetado.
- **Condições de conclusão** — Somente se selecionada em revisão própria, com prova da capacidade e desativação segura.

<a id="revisoes"></a>

## 7. Histórico, fontes e conferência antes da aprovação

| Versão | Estado | Alteração |
|---|---|---|
| 0.1.0 · 27/12/2026 | Proposta | Consolida as 32 tarefas anteriores, propõe 20 entregas, separa os pilotos e centraliza o backlog em um único documento. |

**Mudanças de dependência em relação ao SDD 1.1.** Os códigos NX são IDs de especificação, distintos dos códigos NXO do Atlas. A nova base móvel NX-047 antecede a interface de consulta e as bibliotecas locais. NX-018 aguarda NX-032 para não retomar uma execução sem conseguir verificar a espera. NX-023 inclui NX-032 e NX-051 na regressão operacional. A numeração foi preservada e a ordem de apresentação mudou para favorecer os pilotos.

**Fontes utilizadas.** SDD 1.1, incluindo a matriz de testes, pedido de planejamento em quatro partes, plano do Atlas em seis tarefas documentais e conteúdo das seções recuperadas no histórico da conversa de 27/12. O conteúdo do adendo preservado na conversa orienta as jornadas. A cópia consultada na Biblioteca estava incompleta. Os 12 cenários estão incluídos na seção 4 para dispensar esse arquivo durante a execução. As novas associações, prioridades, esforços, dependências e divisão em fases são propostas desta edição. Os documentos de arquitetura e testes que o projeto ainda produzir precisam ser reconciliados com ela.

### Conferência da NXO-006 e da NXO-001

- [ ] Identificar a revisão do repositório e a decisão de arquitetura vigentes. Confirmar quais partes já existem.
- [ ] Reconciliar E07–E11, E32 e E37. Conferir cada novo identificador e manter a tabela de equivalências, se houver.
- [ ] Validar a ordem das dependências e a independência dos estudos locais. Registrar custos, premissas e riscos que possam alterar a primeira entrega.
- [ ] Testar a interpretação do Markdown pelo Atlas com leitura ou teste isolado. Conferir 52 IDs únicos, campos por tarefa e 12 cenários. Não executar o backlog durante a conferência.
- [ ] Confirmar a política real de cartões e a correspondência por conta, projeto e NX. Se houver diferença de formato, ajustar a leitura ou a exportação derivada e verificar novamente.
- [ ] Registrar o caminho canônico no índice e nas instruções de trabalho dos agentes. Referenciar o mesmo artefato em E35 e E36.
- [ ] Entregar ao proprietário a versão, o identificador imutável, os IDs incluídos e excluídos, riscos, pendências, estimativas e o comando real de aprovação. Aguardar a decisão antes de iniciar implementação.

### Modelo para uma alteração futura

Registrar a proposta com versão de origem, motivo, solicitante, IDs afetados, diferença de escopo, impactos em dependências, critérios, custo e risco, migração de tarefas em andamento e revisão de destino. Vincular à decisão do proprietário no NOUS. Se uma ação estiver em curso, conferir o estado no executor antes de substituir, pausar ou retomar a tarefa.

[Voltar ao índice](#indice) · [Rever a autoridade de cada registro](#governanca)
