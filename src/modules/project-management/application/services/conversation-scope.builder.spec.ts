import { describe, expect, it } from 'vitest'
import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectStatusEnum } from '../../domain/enums/project-status.enum.js'
import { buildConversationScope } from './conversation-scope.builder.js'

function buildProject(name: string, professional: boolean, confidential = false): ProjectEntity {
  return ProjectEntity.create({
    name,
    slug: name.toLowerCase(),
    taskPrefix: name.slice(0, 3).toUpperCase(),
    account: professional ? AgentAccountEnum.WORK : AgentAccountEnum.PERSONAL,
    category: professional ? ProjectCategoryEnum.PROFESSIONAL : ProjectCategoryEnum.PERSONAL,
    status: ProjectStatusEnum.ACTIVE,
    priority: ProjectPriorityEnum.HIGH,
    availableAgents: [AgentRoleEnum.DEVELOPER],
    settings: { repositories: [name.toLowerCase() + '-api'], confidential },
    objectives: [],
  })
}

describe('buildConversationScope', () => {
  const orbita = buildProject('Orbita', true)
  const nimbus = buildProject('Nimbus', true)
  const caderno = buildProject('Caderno', false)
  const zeta = buildProject('Zeta', false, true)
  const projects = [orbita, nimbus, caderno, zeta]

  it('should focus the protected project the message names, by name or repository', () => {
    expect(buildConversationScope('como anda a orbita-api?', projects).project).toEqual({ slug: 'orbita', name: 'Orbita', professional: true })
  })

  it('should treat a confidential personal project as protected but not professional', () => {
    expect(buildConversationScope('e o Zeta?', projects).project).toEqual({ slug: 'zeta', name: 'Zeta', professional: false })
  })

  it('should be personal when only a personal project or no project is named', () => {
    expect(buildConversationScope('e o Caderno?', projects).project).toBeUndefined()
    expect(buildConversationScope('bom dia', projects).project).toBeUndefined()
  })

  it('should keep the pending protected project when the message names no project', () => {
    expect(buildConversationScope('pode seguir', projects, { pendingProjectId: orbita.id }).project?.slug).toBe('orbita')
    expect(buildConversationScope('no Caderno, pode seguir', projects, { pendingProjectId: orbita.id }).project).toBeUndefined()
  })

  it('should keep the previous round project when the message names no project, until another project is named', () => {
    expect(buildConversationScope('dá uma resumida nesse plano', projects, { previousContextProject: 'orbita' }).project?.slug).toBe('orbita')
    expect(buildConversationScope('e o Caderno?', projects, { previousContextProject: 'orbita' }).project).toBeUndefined()
    expect(buildConversationScope('bom dia', projects, { previousContextProject: 'caderno' }).project).toBeUndefined()
  })

  it('should flag two protected projects in one message as ambiguous and show nothing', () => {
    const scope = buildConversationScope('compare a Orbita com a Nimbus', projects)
    expect(scope.ambiguous).toBe(true)
    expect(scope.isVisible('bom dia')).toBe(false)
  })

  it('should show a protected round only what belongs to its project', () => {
    const scope = buildConversationScope('e a Orbita?', projects)
    expect(scope.isVisible('qualquer coisa', 'orbita')).toBe(true)
    expect(scope.isVisible('fala da orbita sem marca')).toBe(true)
    expect(scope.isVisible('qualquer coisa', 'nimbus')).toBe(false)
    expect(scope.isVisible('Orbita e Nimbus juntos')).toBe(false)
    expect(scope.isVisible('bom dia')).toBe(false)
    expect(scope.isVisible('e o Caderno?')).toBe(false)
  })

  it('should hide from a personal round anything tagged or naming a protected project', () => {
    const scope = buildConversationScope('bom dia', projects)
    expect(scope.isVisible('bom dia')).toBe(true)
    expect(scope.isVisible('e o Caderno?')).toBe(true)
    expect(scope.isVisible('e a Orbita?')).toBe(false)
    expect(scope.isVisible('resposta sem nome', 'orbita')).toBe(false)
  })
})
