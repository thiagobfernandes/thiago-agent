export enum PlanRevisionReasonEnum {
  NEW_REQUEST = 'new_request',
  // Complemento do dono a um plano pendente ou a uma demanda existente: a revisão anterior fica em supersedesDemandId.
  OWNER_COMPLEMENT = 'owner_complement',
  CARD_IMPORT = 'card_import',
  // Aprovação de um plano antigo reconstruído (sem plano exibido nesta versão).
  LEGACY_APPROVAL = 'legacy_approval',
}
