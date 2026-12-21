# Decomposição de tarefas

Decompor é dividir uma demanda em entregas que podem ser revisadas uma a uma. O objetivo é que cada cartão no quadro represente algo que alguém consegue conferir pronto.

## Escolha da forma

| Forma | Quando usar | Exemplo |
|---|---|---|
| `single` | Uma entrega pequena, um só resultado | Corrigir o cálculo de frete para CEP do Norte |
| `checklist` | Uma entrega com passos verificáveis, mesmo resultado | Tela de perfil: foto, nome, troca de e-mail |
| `parent_with_subtasks` | Uma entrega grande cujas partes dependem entre si | Recuperação de senha: geração do token, envio do e-mail, tela de nova senha |
| `related_set` | Entregas independentes que podem andar em paralelo | Ajustar três relatórios diferentes |

Prefira a menor forma que cubra a demanda. Na dúvida entre `checklist` e `parent_with_subtasks`, pergunte: cada parte pode ser revisada e entregue sozinha? Se sim, subtarefas. Se não, checklist.

## Regras

- Cada tarefa tem um verbo de resultado no título: "Permitir", "Corrigir", "Exibir", "Enviar". Evite "Ver", "Analisar" e "Mexer".
- Título com até 80 caracteres, sem código interno, sem nome de arquivo.
- Nenhuma tarefa é uma chamada de ferramenta, um commit ou uma etapa do fluxo dos agentes (planejar, revisar, documentar). Essas etapas acontecem dentro de cada tarefa.
- Em `parent_with_subtasks`, a primeira tarefa é a principal e as outras apontam para ela em `parentRef`. A principal descreve o resultado final; as subtarefas, as partes.
- `dependsOn` lista refs do mesmo plano. Não crie dependência circular. Se A depende de B, B não depende de A.
- Item de checklist é uma frase curta e verificável: "Link expira em 1 hora", não "Tratar expiração".

## Sinais de decomposição ruim

- Duas tarefas com o mesmo critério de aceite: junte.
- Uma tarefa com mais de 8 critérios de aceite: divida.
- Tarefa que só faz sentido junto com outra e não pode ser revisada sozinha: vire item de checklist.
- Tarefa "Escrever testes" separada: os testes são parte de cada entrega.

## Errado x certo

Errado (passos internos):
> t1 Ler o módulo de usuários · t2 Criar tabela · t3 Criar rota · t4 Rodar testes

Certo (entregas):
> t1 Permitir redefinir a senha por e-mail (principal)
> t2 Gerar link de redefinição de uso único (parentRef t1)
> t3 Tela para definir a nova senha (parentRef t1, depende de t2)
