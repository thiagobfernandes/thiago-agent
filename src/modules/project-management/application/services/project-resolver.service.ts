import { Injectable } from '@nestjs/common'
import { resolve, sep } from 'node:path'
import { ProjectRepositoryPort } from '../../domain/ports/project.repository.port.js'
import { ProjectCatalogPort } from '../../domain/ports/project-catalog.port.js'
import type { ProjectEntity } from '../../domain/entities/project.entity.js'
import { McpGateway } from './mcp-gateway.service.js'
import { findMentionedProjects, containsWord, normalizeForMatch } from './project-snapshot.builder.js'

type Resolution = { matches: ProjectEntity[]; reason?: string }
type Context = { previous?: readonly string[]; projectId?: string; directory?: string; assistantSlug?: string; register?: boolean }
const mention = (text: string, name: string) => containsWord(normalizeForMatch(text), normalizeForMatch(name))

@Injectable()
export class ProjectResolver {
  constructor(
    private readonly projects: ProjectRepositoryPort,
    private readonly catalog: ProjectCatalogPort,
    private readonly gateway: McpGateway,
  ) {}

  async protectedProjects() {
    return (await this.knownProjects()).filter((p) => p.category === 'professional' || p.settings.confidential === true)
  }

  async knownProjects() {
    const [db] = await this.projects.findMany({ unPaginated: true })
    return [...db, ...(await this.catalog.entries().catch(() => []))]
  }

  async resolve(text: string, context: Context = {}): Promise<Resolution> {
    const [[db], local] = await Promise.all([this.projects.findMany({ unPaginated: true }), this.catalog.entries().catch(() => [])])
    const bySlug = new Map([...local, ...db].map((p) => [p.slug, p]))
    const candidates = [...bySlug.values()]
    const match = (value: string) => [...new Set(findMentionedProjects(value, [...db, ...local]).map((p) => bySlug.get(p.slug)!))]
    let matches = match(text)
    // Respostas curtas não introduzem um novo identificador remoto.
    const continuation = /^(?:continue|continuar|prossiga|pode seguir|sim|ok|segue|e agora|qual o status|status)[.!? ]*$/.test(normalizeForMatch(text.trim()))
    if (matches.length === 0 && !continuation) {
      const remote = await this.gateway.projects().catch(() => [])
      const found = remote.filter((p) => mention(text, p.id) || mention(text, p.name))
      const linked = candidates.filter((p) => found.some((v) => v.id === p.integrations.tbfernandes?.projectId))
      if (!matches.length && found.length && !linked.length)
        return { matches: [], reason: 'Identifiquei o projeto no TBFernandes. Falta associar seu ID ao cadastro local antes de executar.' }
      if (found.length > 1 && linked.length !== found.length)
        return { matches: [], reason: 'Mais de um projeto identificado no TBFernandes. Informe o identificador do projeto.' }
      matches = linked
    }
    if (!matches.length && context.projectId) matches = candidates.filter((p) => p.id === context.projectId)
    if (
      !matches.length &&
      context.assistantSlug &&
      /\b(?:agent-workspace|thiago-agent|do james|no james|skills?|rules?|fluxo do trello|agentes do assistente)\b|\.claude\b/i.test(text)
    )
      matches = candidates.filter((p) => p.slug === context.assistantSlug)
    for (const previous of context.previous ?? []) {
      if (matches.length) break
      matches = match(previous)
    }
    if (!matches.length && context.directory) {
      const cwd = resolve(context.directory) + sep
      matches = candidates.filter((p) => p.workspacePath && cwd.startsWith(resolve(p.workspacePath) + sep))
    }
    if (matches.length !== 1) return { matches }
    let [project] = matches
    if (!project.isActive)
      return { matches: [], reason: 'Identifiquei ' + project.name + ', mas o projeto está pausado ou arquivado. Nenhuma execução foi liberada.' }
    if (!db.includes(project)) {
      if (!context.register) return { matches: [], reason: 'Identifiquei ' + project.name + ' no catálogo local. O projeto ainda não foi importado.' }
      project = await this.projects.registerIfAbsent(project)
      if (!project.isActive) return { matches: [], reason: 'Projeto inativo. Nenhuma execução foi liberada.' }
    }
    return { matches: [project] }
  }
}
