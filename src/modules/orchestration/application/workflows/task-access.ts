import path from 'node:path'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import type { DeveloperReportType } from '../../../agents/index.js'
import type { AdvisorResolutionType } from '../../../argos/index.js'
import { MACHINE_REQUEST_TOOL_NAME } from '../../../machine/index.js'
import { TaskContextPort } from '../../domain/ports/task-context.port.js'

export type AccessRequestType = { reason: string; paths: string[]; commands: string[] }

export type AccessResolutionType = { granted: boolean; note: string }

export type ResolveAccessPropsType = { workspacePath: string; readablePaths: string[]; role: string; accessRequest: AccessRequestType }

const MACHINE_RESULT_LIMIT = 2000
// Pergunta que, no fundo, pede acesso: o histórico mostrou que é a maioria das que paravam a tarefa (21 de 26 em dez/2026).
const ACCESS_QUESTION_PATTERN =
  /\b(disponibiliz\w*|acesso|permiss\w*|liberar?|ler|leitura|n[aã]o (?:consigo|tenho como) (?:ler|abrir|acessar|rodar|executar)|s[oó] o hermes|pedir_ao_hermes|ferramenta)\b/i
const ABSOLUTE_PATH_PATTERN = /(?:^|[\s"'`(,])(\/(?:[\w.@+-]+\/)*[\w.@+-]+)/g

// O que o agente pediu em accessRequest; sem o campo, a pergunta ao dono que só pede leitura de caminhos absolutos vira pedido de acesso.
export function extractAccessRequest(developerReport: DeveloperReportType | undefined): AccessRequestType | undefined {
  const accessRequest = developerReport?.accessRequest
  if (accessRequest && (accessRequest.paths.length || accessRequest.commands.length)) return accessRequest
  const ownerDecision = developerReport?.ownerDecision
  if (!ownerDecision || !isAccessQuestion(ownerDecision)) return undefined
  const paths = extractAbsolutePaths(ownerDecision)
  return paths.length ? { reason: ownerDecision, paths, commands: [] } : undefined
}

export function isAccessQuestion(text: string): boolean {
  return ACCESS_QUESTION_PATTERN.test(text)
}

export function extractAbsolutePaths(text: string): string[] {
  return [...new Set([...text.matchAll(ABSOLUTE_PATH_PATTERN)].map((match) => match[1].replace(/[.,;:]+$/, '')))].filter((candidate) => candidate.length > 1)
}

// O Argos responde com caminhos da pasta principal ou de outro projeto: quem perguntou só consegue usá-los se estiverem na pasta dele.
export function extractAdvisorPaths(advisorResolutions: AdvisorResolutionType[], workspacePath: string): string[] {
  const paths = advisorResolutions
    .flatMap(({ answer, evidence }) => [...extractAbsolutePaths(answer), ...evidence.flatMap(extractAbsolutePaths)])
    .map((candidate) => candidate.replace(/:\d+(?:-\d+)?$/, ''))
    .filter((candidate) => !candidate.startsWith(workspacePath + '/') && candidate !== workspacePath)
  return [...new Set(paths)]
}

export function buildAccessQuestion(accessRequest: AccessRequestType): string {
  return [
    'Precisei de acesso e o sistema não conseguiu resolver sozinho.',
    `Motivo: ${accessRequest.reason}`,
    ...accessRequest.paths.map((p) => `Arquivo: ${p}`),
    ...accessRequest.commands.map((c) => `Comando: ${c}`),
  ].join('\n')
}

export function buildAccessFailureQuestion(accessRequest: AccessRequestType, note: string): string {
  return `${buildAccessQuestion(accessRequest)}\nTentativa do sistema:\n${note}\nComo sigo?`
}

// Fecha o ciclo da falta de acesso sem passar pelo dono: copia os arquivos para a pasta da tarefa e pede os comandos ao Hermes
// com a mesma ferramenta (registro em machine_operations, aviso ao dono e lista exata de comandos) que o agente usaria.
export class TaskAccessResolver {
  constructor(private readonly taskContext?: TaskContextPort) {}

  async resolve({ workspacePath, readablePaths, role, accessRequest }: ResolveAccessPropsType): Promise<AccessResolutionType> {
    const notes: string[] = []
    let granted = false
    if (accessRequest.paths.length) granted = (await this.importPaths(workspacePath, readablePaths, accessRequest.paths, notes)) || granted
    if (accessRequest.commands.length) granted = (await this.runCommands(role, accessRequest, notes)) || granted
    return { granted, note: notes.join('\n') }
  }

  private async importPaths(workspacePath: string, readablePaths: string[], paths: string[], notes: string[]): Promise<boolean> {
    if (!this.taskContext) {
      notes.push('Cópia de arquivos indisponível nesta execução.')
      return false
    }
    const importedTaskContext = await this.taskContext.importPaths({ workspacePath, paths, allowedRoots: readablePaths })
    notes.push(...importedTaskContext.imported.map(({ source, target }) => `Na sua pasta: ${path.relative(workspacePath, target) || '.'} (de ${source})`))
    notes.push(...importedTaskContext.refused.map(({ path, reason }) => `Não copiado: ${path} (${reason})`))
    return importedTaskContext.imported.length > 0
  }

  private async runCommands(role: string, accessRequest: AccessRequestType, notes: string[]): Promise<boolean> {
    const machineTool = CorrelationContext.get()?.projectTools?.[role]?.find((projectTool) => projectTool.name === MACHINE_REQUEST_TOOL_NAME)
    if (!machineTool) {
      notes.push('O Hermes não está disponível para esta etapa.')
      return false
    }
    const machineResult = await machineTool.handle({ motivo: accessRequest.reason.slice(0, 400), comandos: accessRequest.commands })
    const machineText = typeof machineResult === 'string' ? machineResult : JSON.stringify(machineResult)
    notes.push(`Hermes rodou ${accessRequest.commands.join(' ; ')}:\n${machineText.slice(0, MACHINE_RESULT_LIMIT)}`)
    return !machineText.startsWith('RECUSADO')
  }
}
