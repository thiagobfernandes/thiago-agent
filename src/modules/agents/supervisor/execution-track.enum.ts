export enum ExecutionTrackEnum {
  RESEARCH = 'research',
  TEXT_DELIVERY = 'text_delivery',
  DEVELOPMENT = 'development',
  VALIDATION = 'validation',
  LEARNING_ROADMAP = 'learning_roadmap',
  VISUAL_ASSET = 'visual_asset',
}

// Grava no workspace (código ou relatório de validação): só roda com projeto e cartão confirmados.
export function requiresProjectCard(track: ExecutionTrackEnum | undefined): boolean {
  return track === ExecutionTrackEnum.DEVELOPMENT || track === ExecutionTrackEnum.VALIDATION
}
