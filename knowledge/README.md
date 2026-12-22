# Biblioteca de conhecimento

Conhecimentos em Markdown que os agentes da plataforma compartilham. O módulo `src/modules/knowledge` localiza e lê os arquivos; cada agente declara o que usa no campo `knowledge` da sua definição.

| Pasta                 | Conteúdo                                                                                                                    |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `global/`             | Segurança, informação confiável (contra alucinação), comportamento e comunicação                                            |
| `engineering/`        | Arquitetura, decisões de arquitetura, SOLID, testes, código confiável e documentação de bibliotecas                         |
| `project-management/` | Planejamento, decomposição, critérios de aceite, priorização, riscos, delegação, Kanban e colaboração entre agentes (Atlas) |
| `conversational/`     | Personalidade do James (jeito de ser e de falar), separada das regras de decisão do prompt                                  |
| `skills/`             | Roteiros passo a passo, um `SKILL.md` por pasta                                                                             |

## Identificadores

O id é o caminho sem extensão, em kebab-case e com a categoria: `global/security` lê `global/security.md`, e `skills/debugging` lê `skills/debugging/SKILL.md`.

## Adicionar ou editar

1. Crie ou edite o `.md`. A mudança vale na próxima execução do agente, sem build nem restart.
2. Para um agente passar a usar um conhecimento novo, inclua o id em `knowledge`, no `<nome>.definition.ts` dele.
3. Rode `npm test`: um teste confere se todo id declarado existe.

## O que entra aqui

- Entra: conteúdo usado por mais de um agente ou roteiro que evolui separado do código. Crie a categoria (pasta) só quando houver o primeiro arquivo.
- Não entra: identidade, papel, ferramentas e formato de saída de um agente (ficam na definição), convenções deste repositório (ficam em `.claude/rules/`) e segredos, porque tudo aqui vai para o modelo.

## Como escrever

- Regra que dá para verificar, com o que fazer em cada situação. "Seja cuidadoso" não muda nada; "só diga que funciona depois de executar" muda.
- Onde houver confusão comum, mostre o errado e o certo.
- Diga também quando a regra não se aplica, para o agente não exagerar.
- Cada regra mora num arquivo só.

O conteúdo declarado entra inteiro no contexto em toda execução: cada arquivo tem no máximo 800 palavras, e o agente declara só o que usa. Texto que só algumas tarefas pedem vai para `capabilities/skills`.

## Prioridade em conflito

Segurança, instruções do agente, convenções do projeto, demais conhecimentos, nessa ordem. Todo agente declara `global/security` e `global/grounding`; um teste confere.
