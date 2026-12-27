# Regras de negócio

## Decisões
1. Só o dono, na conversa individual, responde a uma pergunta.
2. Cada pergunta aceita uma resposta. A segunda igual não cria execução.
3. "Sim" não escolhe entre alternativas; opção que não foi oferecida é recusada.
4. Resposta enviada antes da pergunta atual, ou citando uma antiga, não vale para a atual.
5. Com mais de uma pergunta possível, o NOUS pergunta qual é.
6. Com um plano na tela esperando aprovação, "sim" é do plano.
7. Pergunta não expira por tempo; só deixa de valer quando a tarefa é cancelada, retomada ou recebe outra pergunta.

## Recuperação
8. A situação da tarefa ou do cartão nunca prova atividade.
9. O vigia só recoloca na fila execução sem job; nunca interrompe, cancela ou aprova.
10. Etapa de escrita interrompida no meio não é repetida: vai para o dono.
11. No máximo 3 recuperações por execução; parada há mais de 24 h só gera aviso.
12. Um aviso por execução e motivo.

## Argos
13. Argos não é o dono: não aprova, não cancela, não publica e não muda escopo.
14. Acompanhamento que pareça ordem do dono é descartado.
15. Decisão do dono continua indo para o dono.
16. No máximo 2 complementos por resposta.
17. Projeto profissional não vai a modelo de revisão.
18. Argos não avalia o que ele mesmo escreveu.

## Informação
19. O que não foi registrado sai como "indisponível", nunca zero nem suposição.
20. Falha ao ler o estado é dita ao dono; o James não preenche a lacuna.
