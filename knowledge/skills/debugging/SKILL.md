---
name: debugging
description: Método para encontrar a causa raiz de um erro antes de corrigir. Use quando um teste, build ou comportamento falhar.
---

# Depuração

1. Reproduza a falha e leia a mensagem e o stack inteiros.
2. Reduza ao menor caso que ainda falha.
3. Levante uma hipótese sobre a causa e teste só ela, com uma mudança por vez.
4. Corrija a causa, não o sintoma. Um `try/catch` vazio ou um valor padrão que esconde o erro não é correção.
5. Rode de novo o caso que falhava e depois os testes relacionados.
6. Remova logs e código temporários.

Se duas tentativas falharem, pare e reveja a hipótese em vez de empilhar mudanças.
