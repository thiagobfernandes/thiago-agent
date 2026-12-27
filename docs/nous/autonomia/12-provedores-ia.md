# Provedores de revisão

| Opção | A favor | Contra | Decisão |
|---|---|---|---|
| A. Só regras | sem custo, previsível, testável | não avalia conteúdo | padrão |
| B. Segundo Claude | mesmo runtime, custo informado, cancelável | mesma família do autor | disponível |
| C. Codex | outra família de modelo | sem custo em dólar; não dá para cancelar pelo sinal do Argos | disponível |
| D. Híbrido | regras primeiro, modelo só no que sobra | dois caminhos para manter | **adotada** |

`ReviewProviderPort` tem `evaluate`, `name` e `capabilities`. `classify`, `generateFollowUp` e `summarize` vêm na mesma resposta de `evaluate`; `getUsage` volta no resultado; `cancel` é o `AbortController`; a saúde do provedor é o circuito. Métodos separados significariam mais chamadas pagas.

O Argos não usa troca automática de provedor: se o escolhido falha, valem as regras.

## Codex: o que a documentação diz (consulta em 27/12/2026)

- Entrar com chave de API usa o preço padrão da API; entrar com ChatGPT consome a franquia do plano ([auth](https://learn.chatgpt.com/docs/auth), [pricing](https://learn.chatgpt.com/docs/pricing)).
- Para automação, chave de API é o padrão recomendado (auth).
- `codex exec` aceita `--output-schema` e informa tokens em `--json` ([non-interactive](https://learn.chatgpt.com/docs/non-interactive-mode)).
- A franquia restante aparece nas configurações e em `/status`. Não achei nessas páginas um endpoint para consultá-la.

As páginas foram lidas por resumo automático; confira antes de contratar algo. Nada foi assinado, e nenhuma credencial foi lida ou copiada. O provedor Codex reaproveita o runtime que já existia e **não foi chamado de verdade nesta missão**.
