import Joi from 'joi'

export enum TokenOptimizationModeEnum {
  OFF = 'off',
  OBSERVE = 'observe',
  ON = 'on',
}

export enum EffortPolicyEnum {
  OFF = 'off',
  BY_ROLE = 'by_role',
}

export type TokenOptimizationEnvironmentType = {
  AGENT_TOKEN_METER: boolean
  AGENT_TOKEN_READ_GATE: TokenOptimizationModeEnum
  AGENT_TOKEN_READ_MAX_LINES: number
  AGENT_TOKEN_READ_GATE_EXEMPT: string
  AGENT_TOKEN_BASH_TRIM: TokenOptimizationModeEnum
  AGENT_TOKEN_BASH_MAX_LINES: number
  AGENT_TOKEN_REPEAT_READ: TokenOptimizationModeEnum
  AGENT_TOKEN_OUTPUTS_PATH: string
  AGENT_EFFORT_POLICY: EffortPolicyEnum
  AGENT_BULK_READER_DELEGATE: boolean
}

const modeSchema = (defaultMode: TokenOptimizationModeEnum) =>
  Joi.string()
    .valid(...Object.values(TokenOptimizationModeEnum))
    .empty('')
    .default(defaultMode)

// Cada mecanismo nasce desligado ou só observando: com off, as opções enviadas ao SDK são as de antes (docs/nous/tokens/02-arquitetura-e-decisoes.md).
export const TokenOptimizationEnvironmentSchema = Joi.object<TokenOptimizationEnvironmentType>({
  AGENT_TOKEN_METER: Joi.boolean().empty('').default(true),
  AGENT_TOKEN_READ_GATE: modeSchema(TokenOptimizationModeEnum.OBSERVE),
  AGENT_TOKEN_READ_MAX_LINES: Joi.number().integer().min(50).empty('').default(350),
  // Sufixos separados por vírgula que o gate nunca recusa (ex.: .md,package-lock.json).
  AGENT_TOKEN_READ_GATE_EXEMPT: Joi.string().allow('').default(''),
  AGENT_TOKEN_BASH_TRIM: modeSchema(TokenOptimizationModeEnum.OBSERVE),
  AGENT_TOKEN_BASH_MAX_LINES: Joi.number().integer().min(50).empty('').default(200),
  AGENT_TOKEN_REPEAT_READ: modeSchema(TokenOptimizationModeEnum.OBSERVE),
  AGENT_TOKEN_OUTPUTS_PATH: Joi.string().empty('').default('storage/tool-outputs'),
  AGENT_EFFORT_POLICY: Joi.string()
    .valid(...Object.values(EffortPolicyEnum))
    .empty('')
    .default(EffortPolicyEnum.OFF),
  // Ferramenta ler_com_leitor: um modelo econômico lê os arquivos e devolve a resposta com arquivo:linha (ADR-T09).
  AGENT_BULK_READER_DELEGATE: Joi.boolean().empty('').default(false),
})
