import { access } from 'node:fs/promises'
import path from 'node:path'
import { Options } from '@anthropic-ai/claude-agent-sdk'
import { ExceptionStatusEnum } from '../../domain/enums/exception-status.enum.js'
import { DomainException } from '../../domain/exceptions/domain.exception.js'
import { AgentToolNameEnum } from '../domain/agent-tool.js'

const SKILLS_PLUGIN_NAME = 'nous'
export const SKILL_TOOL_NAME = 'Skill'
const SKILL_FILE_NAME = 'SKILL.md'

type AgentSkillOptionsType = Pick<Options, 'skills' | 'plugins'> & { toolNames: string[]; toolRules: string[] }

// O SDK ignora em silêncio uma skill que não existe: sem esta checagem o agente rodaria sem a capacidade que declarou.
export async function validateAgentSkills(skillNames: readonly string[], pluginPath: string): Promise<void> {
  for (const skillName of skillNames) {
    await validateAgentSkill(skillName, pluginPath)
  }
}

// `skills` é a lista de permissão: o próprio SDK recusa as demais, mesmo com bypassPermissions.
export function buildAgentSkillOptions(
  skillNames: readonly string[],
  pluginPath: string,
  agentToolNames: readonly string[],
): AgentSkillOptionsType | undefined {
  if (skillNames.length === 0) return undefined
  return {
    skills: skillNames.map((skillName) => `${SKILLS_PLUGIN_NAME}:${skillName}`),
    plugins: [{ type: 'local', path: pluginPath, skipMcpDiscovery: true }],
    toolNames: [SKILL_TOOL_NAME],
    toolRules: agentToolNames.includes(AgentToolNameEnum.READ) ? buildReferenceReadRules(skillNames, pluginPath) : [],
  }
}

// A skill fica fora da pasta de trabalho: sem a regra, o agente confinado abre o SKILL.md mas não os arquivos de apoio.
function buildReferenceReadRules(skillNames: readonly string[], pluginPath: string): string[] {
  return skillNames.map((skillName) => `${AgentToolNameEnum.READ}(/${buildSkillPath(skillName, pluginPath)}/**)`)
}

async function validateAgentSkill(skillName: string, pluginPath: string): Promise<void> {
  try {
    await access(path.join(buildSkillPath(skillName, pluginPath), SKILL_FILE_NAME))
  } catch {
    throw new DomainException('load-agent-skill', 'skill not found', `skill '${skillName}' does not exist`, ExceptionStatusEnum.NOT_FOUND)
  }
}

function buildSkillPath(skillName: string, pluginPath: string): string {
  return path.join(pluginPath, 'skills', skillName)
}
