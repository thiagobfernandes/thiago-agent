# Biblioteca de fontes

Material que os agentes especialistas pesquisam para responder. Diferente de `knowledge/`, que entra inteiro no prompt: aqui o agente procura e lê só o que precisa.

| Coleção | Agente | Conteúdo |
|---|---|---|
| `agent-engineering/` | Study Guide | `trilha.md` e artigos e cursos da Anthropic, LangChain e Hugging Face |
| `masters/` | Masters Advisor | Editais, anexos, regulamentos e páginas do PPGCC-CM (UTFPR Campo Mourão) |

## Atualizar

```bash
npm run library:sync              # tudo
npm run library:sync -- masters   # só uma coleção
```

Baixa o que está em `sources.json` para `<coleção>/sources/` (fora do Git) e refaz o `INDEX.md`. Vale na próxima pergunta, sem restart. Se algum download falhar, o comando avisa e mantém a cópia anterior. Precisa de `pdftotext` e `unzip` instalados.

## Adicionar material

- **Página da web**: inclua a `url` em `sources.json` e sincronize. `follow` e `exclude` (expressões regulares) escolhem quais links da página também baixar; `indexOnly` usa a página só para achar links.
- **Anotação sua**: crie um `.md` na pasta da coleção, fora de `sources/`, que é reescrita a cada sincronização, e cite o arquivo no prompt do agente.

As páginas de resultado da seleção ficam de fora de propósito: trazem nomes de outros candidatos.
