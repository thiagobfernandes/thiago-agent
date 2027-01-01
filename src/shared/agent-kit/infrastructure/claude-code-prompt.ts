import type { Options } from '@anthropic-ai/claude-agent-sdk'
import { parseProjectList } from './project-settings.factory.js'

export const DEFAULT_CLAUDE_CODE_PROMPT_ROLES = 'supervisor,developer,reviewer,documentation'

type ClaudeCodePromptInputType = {
  role: string
  prompt: string
  // Perfil no modelo econômico (pesquisa, encaminhamento): turno curto, o prompt base só encareceria.
  economyModel?: boolean
  roles: string
}

// Quem trabalha dentro do projeto parte do prompt do Claude Code (explorar, conferir, relatar) e recebe as regras do NOUS no fim,
// como a sessão de desenvolvimento. Os demais papéis seguem só com o prompt próprio.
export function buildSystemPromptOption({ role, prompt, economyModel, roles }: ClaudeCodePromptInputType): Options['systemPrompt'] {
  if (economyModel || !parseProjectList(roles).includes(role)) return prompt
  return { type: 'preset', preset: 'claude_code', append: prompt }
}
