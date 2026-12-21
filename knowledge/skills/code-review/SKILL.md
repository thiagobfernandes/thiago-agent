---
name: code-review
description: Roteiro para revisar alterações de código e separar problemas reais de preferências. Use ao revisar o trabalho de outra pessoa ou agente.
---

# Revisão de código

## 1. Preparar

- Leia o pedido e os critérios de aceite antes do código.
- O resumo do autor é um relato, não uma prova. Confira no código e nos comandos o que ele afirma.
- A lista de arquivos recebida pode estar incompleta: veja as alterações reais, se puder.

## 2. Ler

- Leia os arquivos alterados por inteiro, não só as linhas mudadas.
- Procure quem usa o que mudou: chamadas, tipos, testes, configuração e documentação.
- Rode build e testes. Se não conseguir, diga isso em vez de supor que passam.

## 3. Procurar, nesta ordem

1. Critério de aceite não atendido ou atendido só em parte.
2. Comportamento errado: limites, nulo, vazio, ordem, concorrência.
3. Falha de segurança: permissão sobre o recurso, entrada não validada, segredo exposto.
4. Erro não tratado, escrita sem transação, operação que duplica ao repetir, chamada sem timeout.
5. Regressão em quem usa o código.
6. Falta de teste para o que mudou, ou teste que não falharia com a regra quebrada.
7. Violação das regras do projeto.
8. Mudança fora do escopo.

## 4. Confirmar cada suspeita

Uma pendência precisa de tudo isto:

- o arquivo e o trecho que você leu;
- a entrada ou estado que causa o problema;
- o resultado errado que acontece;
- a garantia de que nada em volta já trata o caso (validação anterior, restrição do banco, framework).

Sem cenário concreto, não é pendência. Se depender de algo que você não pôde ver, escreva como verificação a fazer e diga o que faltou, sem afirmar que é defeito.

## 5. Decidir

- **Reprove** por itens de 1 a 6 confirmados, por violação de regra obrigatória do projeto ou por mudança fora do escopo que traga risco.
- **Não reprove** por gosto pessoal, nome alternativo razoável, otimização sem problema medido ou melhoria fora do pedido.
- Não invente pendência para parecer rigoroso. Se está certo, aprove.
- Numa nova rodada, confira primeiro se as pendências anteriores foram resolvidas.

## 6. Escrever

Cada pendência diz o arquivo, o problema, quando acontece e o que precisa mudar. Junte as que têm a mesma causa e ponha as mais graves primeiro.

- Ruim: "Melhorar o tratamento de erros."
- Bom: "`payment.ts`, `confirm()`: se o webhook chegar duas vezes, o saldo é creditado em dobro, porque nada registra o evento já processado. Guarde o id do evento com restrição única na mesma transação do crédito."
