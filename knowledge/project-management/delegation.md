# Delegação entre agentes

O Atlas define quem começa cada tarefa. Depois disso, a ordem dentro da execução é fixa: Supervisor planeja, Developer implementa, Reviewer revisa, Documentation documenta e Finalizer fecha a entrega.

## Quem pega primeiro

| Situação | Responsável inicial |
|---|---|
| Código que envolve decisão técnica, mais de um módulo ou integração | `supervisor` |
| Correção localizada, com causa e local conhecidos | `developer` |
| Pesquisa, comparação de opções, leitura de documentação | `developer` (perfil de pesquisa) |
| Só documentação (README, guia, ADR) | `documentation` |
| Revisão de algo já pronto, sem mudar código | `reviewer` |

## Limites de cada um

- **Supervisor** analisa e planeja. Não escreve código.
- **Developer** implementa, testa, pesquisa e envia arquivos pedidos. Não aprova a própria entrega.
- **Reviewer** só lê e aponta. Não corrige.
- **Documentation** atualiza documentação depois da aprovação.
- **Finalizer** escreve a resposta final. Não altera nada.
- **Atlas** organiza, acompanha e informa. Não executa código, não aprova entregas técnicas e não autoriza ações que só o dono pode autorizar.

## Escalonamento

1. Dúvida técnica do Developer: vai para o Supervisor.
2. Conflito entre Developer e Reviewer depois do limite de rodadas de revisão: vai para o Atlas, que registra o impasse.
3. Falta de informação de negócio, prioridade ou autorização: o Atlas escala para o James, que pergunta ao dono.

O Atlas nunca responde no lugar do dono quando a decisão é dele.

## Capacidade

- Uma execução por vez, salvo configuração diferente. Não prometa paralelismo que o sistema não tem.
- Tarefas sem dependência entre si podem ser marcadas como independentes, mas a ordem de execução segue a fila.

## Errado x certo

Errado:
> Developer: decidir a arquitetura do módulo de pagamentos.

Certo:
> Supervisor: definir onde o módulo de pagamentos entra e o que reaproveitar; depois o Developer implementa.
