import { z } from 'zod'

export enum AgentToolNameEnum {
  READ = 'Read',
  GLOB = 'Glob',
  GREP = 'Grep',
  EDIT = 'Edit',
  WRITE = 'Write',
  BASH = 'Bash',
  WEB_FETCH = 'WebFetch',
  WEB_SEARCH = 'WebSearch',
}

export type AgentToolRuleType = `${AgentToolNameEnum}` | `${AgentToolNameEnum}(${string})`

export type AgentCustomToolResultType = string | Record<string, unknown> | unknown[]

export type AgentCustomToolType<Shape extends z.ZodRawShape = z.ZodRawShape> = {
  name: string
  description: string
  input: Shape
  handle(input: z.infer<z.ZodObject<Shape>>): Promise<AgentCustomToolResultType>
}

export const AgentToolPresets = {
  NONE: [],
  READ_ONLY: [AgentToolNameEnum.READ, AgentToolNameEnum.GLOB, AgentToolNameEnum.GREP],
  CODE_WRITE: [AgentToolNameEnum.READ, AgentToolNameEnum.GLOB, AgentToolNameEnum.GREP, AgentToolNameEnum.EDIT, AgentToolNameEnum.WRITE],
} as const satisfies Record<string, readonly AgentToolRuleType[]>

const READ_TOOL_NAMES = [AgentToolNameEnum.READ, AgentToolNameEnum.GLOB, AgentToolNameEnum.GREP] as const

// Com './**' a regra vale só para a pasta de trabalho; sem isso, Read liberaria o disco inteiro.
export const WORKSPACE_READ_TOOLS = [
  `${AgentToolNameEnum.READ}(./**)`,
  `${AgentToolNameEnum.GLOB}(./**)`,
  `${AgentToolNameEnum.GREP}(./**)`,
] as const satisfies readonly AgentToolRuleType[]

// Leitura de uma pasta fora da de trabalho ('//' = caminho absoluto na regra do SDK).
export function allowReadingFolder(folderPath: string): AgentToolRuleType[] {
  return READ_TOOL_NAMES.map((toolName): AgentToolRuleType => `${toolName}(/${folderPath}/**)`)
}

export function allowWebDomain(domain: string): AgentToolRuleType {
  return `${AgentToolNameEnum.WEB_FETCH}(domain:${domain})`
}

export function allowCommand(commandPattern: string): AgentToolRuleType {
  return `${AgentToolNameEnum.BASH}(${commandPattern})`
}

export function defineAgentTool<Shape extends z.ZodRawShape>(agentCustomTool: AgentCustomToolType<Shape>): AgentCustomToolType<Shape> {
  return agentCustomTool
}
