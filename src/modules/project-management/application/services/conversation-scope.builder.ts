import type { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import { findMentionedProjects } from './project-snapshot.builder.js'
import { TaskManager } from './task-manager.service.js'

export type ConversationScopeProjectType = { slug: string; name: string; professional: boolean }

// Escopo de uma rodada da conversa, decidido localmente (nome, slug, prefixo ou repositório citado; sem modelo) antes de
// montar o prompt. Projeto protegido = profissional ou confidencial.
export type ConversationScopeType = {
  // Projeto protegido da rodada. Ausente = rodada pessoal.
  project?: ConversationScopeProjectType
  // A mensagem cita mais de um projeto protegido: não há escopo seguro para responder de uma vez.
  ambiguous: boolean
  // Se uma mensagem do histórico pode entrar no prompt desta rodada.
  isVisible: (text: string, contextProject?: string) => boolean
}

// O escopo é o projeto protegido citado. Sem citação de projeto nenhum, vale o do plano pendente (o "pode seguir" continua nele).
// Citar outro projeto, mesmo pessoal, tira a rodada do escopo do plano pendente.
export function buildConversationScope(text: string, knownProjects: ProjectEntity[], pendingProjectId?: string): ConversationScopeType {
  const mentioned = findMentionedProjects(text, knownProjects)
  const mentionedProtected = mentioned.filter((project) => TaskManager.sensitive(project))
  if (mentionedProtected.length > 1) return { ambiguous: true, isVisible: () => false }
  const focus =
    mentionedProtected[0] ?? (mentioned.length ? undefined : knownProjects.find((project) => project.id === pendingProjectId && TaskManager.sensitive(project)))
  return {
    project: focus && { slug: focus.slug, name: focus.name, professional: focus.category === ProjectCategoryEnum.PROFESSIONAL },
    ambiguous: false,
    isVisible: (message, contextProject) => isVisibleInScope(message, contextProject, focus, knownProjects),
  }
}

// Rodada protegida: só o que é do projeto (marcado com ele ou, nas mensagens antigas sem marca, que só cita ele).
// Rodada pessoal: nada marcado como protegido nem que cite projeto protegido.
function isVisibleInScope(message: string, contextProject: string | undefined, focus: ProjectEntity | undefined, knownProjects: ProjectEntity[]): boolean {
  const mentioned = findMentionedProjects(message, knownProjects)
  if (focus) {
    if (contextProject) return contextProject === focus.slug
    return mentioned.length > 0 && mentioned.every((project) => project.slug === focus.slug)
  }
  return !contextProject && mentioned.every((project) => !TaskManager.sensitive(project))
}
