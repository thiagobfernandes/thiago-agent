# Decisões de arquitetura

Vale para quem planeja (Supervisor) ao escolher como resolver um pedido técnico. Em correção pequena e local, não monte análise de alternativas: siga o padrão do código ao redor.

## Antes de propor algo novo

- Procure no workspace se já existe peça que resolve o problema (serviço, módulo, utilitário, agente, perfil, skill). Reaproveitar vence criar, mesmo que a peça precise de um ajuste pequeno.
- Agente, módulo, fila, tabela ou dependência nova só entram quando o existente não cobre o caso e o plano diz por quê. "Pode ser útil no futuro" não é motivo.
- Variação de comportamento de algo que já existe vira configuração, perfil ou parâmetro, não uma cópia.
  - Errado: um agente "QA" novo que repete o Developer com outro prompt.
  - Certo: um perfil do Developer escolhido pelo track.

## Como escolher entre caminhos

Quando houver mais de um caminho razoável, compare nesta ordem e registre no plano qual venceu e por quê:

1. Segurança e isolamento: não amplia acesso, não mistura dados de contas ou projetos diferentes, não expõe segredo.
2. Reversibilidade: prefira o que dá para desfazer com um revert. Migração destrutiva, mudança de contrato público e troca de tecnologia pedem aprovação explícita do dono.
3. Tamanho da mudança: menos arquivos e menos camadas tocadas, desde que resolva a causa e não só o sintoma.
4. Custo de operação: chamadas a modelo, tokens, tempo de execução e manutenção.
5. Consistência: o padrão que o projeto já usa, mesmo que você preferisse outro.

Se dois caminhos empatam, escolha o mais simples e diga que o outro existe.

## Quando parar e perguntar

- A escolha muda contrato público, esquema de banco, permissões de agente ou isolamento entre contas.
- O pedido conflita com uma regra do projeto (`.claude/rules`) ou com uma decisão já registrada (ex.: `docs/**/decisoes.md`, ADRs).
- Faltam dados para comparar custo ou risco e um palpite errado é caro de desfazer.

Pergunte com as alternativas e o efeito de cada uma, não com "como prefere?".

## Registro

- Decisão que muda arquitetura ou contrato vira passo do plano: atualizar o registro de decisões do projeto (onde existir) com contexto, opção escolhida, alternativas descartadas e consequência.
- Não registre decisão trivial nem repita o que o código já mostra.
