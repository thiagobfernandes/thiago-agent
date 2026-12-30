# Token Optimization & Model Routing · Requisitos, regras e casos de uso

## Requisitos funcionais

| Id | Requisito | Fase do roadmap |
|---|---|---|
| RF-01 | Registrar, por execução, o tamanho do resultado de cada ferramenta (bytes, linhas, tokens estimados), sem conteúdo | 1 |
| RF-02 | Detectar uma leitura repetida de arquivo sem mudança na mesma execução e na mesma tarefa, por hash do caminho e do conteúdo | 1 (medir), 3 (agir) |
| RF-03 | Relatório de tokens por agente, modelo, projeto, tarefa, sessão e período, com input, output, cache read e cache write separados e a taxa de cache | 1 |
| RF-04 | Diferenciar valor real (informado pelo provedor) de estimado (calculado pelo NOUS) em toda métrica | 1 |
| RF-05 | Usar a complexidade estimada no plano aprovado para escolher o modelo, com piso e teto por papel | 2 |
| RF-06 | Configurar `effort` por papel e por complexidade | 2 |
| RF-07 | Camada central de roteamento (`ModelRouter`) que decide entre execução determinística, modelo econômico, intermediário e avançado, com motivo gravado | 2 |
| RF-08 | Port de provedor de modelo independente de fornecedor (Claude e Codex hoje; OpenAI, Gemini e Ollama preparados, desligados) | 2 |
| RF-09 | Gate de leitura integral: acima de N linhas (padrão 350), o `Read` sem intervalo é recusado com orientação; com `offset`/`limit`, passa | 3 |
| RF-10 | Corte de saída de comando: acima de N linhas, o modelo recebe o começo, o fim, o código de saída e o caminho da saída completa | 3 |
| RF-11 | Teto de tamanho para `WebFetch` e resultado de MCP, com o caminho do conteúdo completo | 3 |
| RF-12 | Recuperação integral sob demanda: ler o arquivo de saída por intervalo ou pedir explicitamente a leitura completa | 3 |
| RF-13 | Verificação determinística: build, lint e testes rodados pelo backend, com resumo estruturado para o Developer e o Reviewer | 4 |
| RF-14 | Resumo determinístico de git (arquivos alterados, estatística e diff por arquivo sob demanda) para o Reviewer e a Documentation | 4 |
| RF-15 | Bulk Reader: mapa de módulos, símbolos, assinaturas e dependências, com `arquivo:linha`, por AST e ripgrep, sem modelo | 5 |
| RF-16 | Bulk Reader com delegação opcional a modelo econômico (desligada por padrão), com o consumo do auxiliar contabilizado | 5 |
| RF-17 | Contrato de transferência entre agentes (tarefa, objetivo, estado, requisitos, decisões, arquivos, testes, pendências, impedimentos, referências, evidências) | 6 |
| RF-18 | Cache de mapa do repositório e de resumos de arquivo, invalidado por commit, hash de conteúdo, branch e worktree, isolado por projeto | 6 |
| RF-19 | Orçamento de tokens por agente, projeto, tarefa, sessão, modelo e período, em modo de observação (alerta, sem bloqueio) | 7 |
| RF-20 | Detecção de consumo anormal (execução acima do p90 do papel) com aviso ao dono | 7 |
| RF-21 | Leitura de consumo e eficiência pronta para o NOUS Studio (endpoint ou consulta documentada) | 7 |
| RF-22 | Bateria comparativa original × otimizado com custo, tokens, tempo, chamadas, qualidade, sucesso e retrabalho | 8 |

## Requisitos não funcionais

| Id | Requisito |
|---|---|
| RNF-01 | Cada mecanismo tem flag própria, desligada ou em observação por padrão, e volta ao comportamento anterior ao desligar (rollback sem deploy de código) |
| RNF-02 | Falha de um mecanismo de economia nunca derruba a execução: o hook devolve o resultado original (fail-open) e registra o evento |
| RNF-03 | Nenhum mecanismo afrouxa segurança: os hooks de segredo, comando destrutivo, operação e lista exata continuam antes e independentes |
| RNF-04 | Telemetria sem conteúdo: só tamanhos, contagens, hashes e nomes de ferramenta (regra 08). O caminho de arquivo entra só como hash |
| RNF-05 | Economia medida no total: os tokens do modelo auxiliar e do backend entram na conta antes de declarar ganho |
| RNF-06 | Projeto profissional e confidencial nunca vai a um provedor novo nem a uma conta diferente da roteada por `routeAccount` |
| RNF-07 | Nenhum provedor, serviço pago ou dependência nova sem autorização do dono |
| RNF-08 | Sobrecarga de cada hook abaixo de 20 ms p95 (eles rodam no processo) |
| RNF-09 | Arquitetura hexagonal do projeto: ports em `application/ports` do `agent-kit`, adapters em `infrastructure`, nada de SDK fora do runtime |

## Regras de negócio

| Id | Regra |
|---|---|
| RN-01 | A independência do Reviewer e do Argos é preservada: eles recebem o resumo **e** continuam podendo ler as fontes originais. O resumo nunca substitui a evidência |
| RN-02 | O que é sempre preservado numa compactação: objetivo, requisitos, decisões, autorizações, impedimentos, evidências, critérios de aceite e restrições |
| RN-03 | Modelo nunca afrouxa autorização: conta, aprovação, ferramentas e hooks são decididos antes e independentes do roteamento (como já vale no `chooseModel`) |
| RN-04 | Projeto profissional com efeito externo mantém o modelo principal (regra atual do `isRiskElevated`) |
| RN-05 | A rodada irrestrita do James e do Hermes (regra 09) não recebe hooks novos de bloqueio. Recebe só os de medição, que não mudam o resultado |
| RN-06 | O orçamento começa em observação. Bloquear por orçamento é decisão do dono, por escrito, com os limites tirados da observação |
| RN-07 | Meta só é considerada atingida com evidência da bateria comparativa, nunca por estimativa |
| RN-08 | Leitura recusada pelo gate sempre diz como ler: por intervalo, pelo Bulk Reader ou pedindo a leitura integral |

## Casos de uso

| Id | Ator | Fluxo principal | Resultado |
|---|---|---|---|
| UC-01 | Developer | Roda `npm test`, que devolve 2.000 linhas | Recebe as últimas falhas, a contagem, o código de saída e o caminho do log completo |
| UC-02 | Supervisor | Pede `Read` de um arquivo de 1.200 linhas sem intervalo | Recebe a recusa com a orientação e o mapa de símbolos do arquivo; lê só o trecho que precisa |
| UC-03 | Reviewer | Começa a revisão | Recebe o resumo de git e o relatório de verificação do backend; abre só os arquivos e trechos que quer conferir |
| UC-04 | Atlas | Aprova um plano de complexidade média | Supervisor e Reviewer rodam no modelo intermediário; o motivo fica em `modelDecision` |
| UC-05 | Dono | Pergunta "consumo da semana" | Recebe, sem modelo, os tokens e o custo por agente, a taxa de cache e as execuções anormais |
| UC-06 | Dono | Desliga um mecanismo (`AGENT_TOKEN_READ_GATE=off`) | Na próxima execução o comportamento volta ao anterior |
| UC-07 | Backend | Execução passa do p90 de custo do papel | Aviso ao dono com a tarefa, o agente e o consumo, sem interromper |
