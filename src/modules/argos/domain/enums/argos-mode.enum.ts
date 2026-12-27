export enum ArgosModeEnum {
  OFF = 'OFF',
  // Avalia e grava; ninguém é avisado e nada muda.
  SHADOW = 'SHADOW',
  // Também avisa o dono quando uma entrega não fecha.
  SUGGEST = 'SUGGEST',
  // Também pede complemento ao James antes de a resposta sair.
  AUTO_REVIEW = 'AUTO_REVIEW',
}
