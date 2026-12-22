import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import { RepositoryProviderEnum } from '../../domain/enums/repository-provider.enum.js'
import type { RepositoryHostPort } from '../../domain/ports/repository-host.port.js'
import { catalog } from '../../infrastructure/project-catalog.js'
import { RepositoryHostToolsService } from './repository-host-tools.service.js'

function buildProject(repositoryHost?: Record<string, unknown>, repositories?: string[]): ProjectEntity {
  const [definition] = catalog.parse([
    {
      name: 'Orbita',
      slug: 'orbita',
      taskPrefix: 'ORB',
      category: ProjectCategoryEnum.PROFESSIONAL,
      account: 'work',
      ...(repositories ? { repositories } : {}),
      ...(repositoryHost ? { repositoryHost } : {}),
    },
  ])
  return ProjectEntity.create(definition)
}

const forgejo = { provider: RepositoryProviderEnum.FORGEJO, organization: 'exemplo', baseUrl: 'https://git.exemplo.com.br', tokenEnv: 'ORBITA_ACCESS_TOKEN' }

function buildService(configured = true) {
  const repositoryHost = {
    isConfigured: vi.fn(() => configured),
    listOpenPullRequests: vi.fn(async () => [
      {
        id: '1',
        title: 'PR com ghp_abcdefghijklmnopqrstuvwxyz0123456789',
        author: 'a',
        sourceBranch: 'x',
        targetBranch: 'main',
        url: 'u',
        draft: false,
        createdAt: 'd',
      },
    ]),
  } satisfies RepositoryHostPort
  return { service: new RepositoryHostToolsService(repositoryHost), repositoryHost }
}

describe('RepositoryHostToolsService', () => {
  it('should give the technical agents a pull request reader limited to the project repositories when the token is set', async () => {
    const { service, repositoryHost } = buildService()
    const project = buildProject(forgejo, ['orbita-api', 'orbita-front'])

    const [tool] = service.tools(project, AgentRoleEnum.REVIEWER)
    const result = await tool.handle({ repository: 'orbita-api' } as never)

    expect(tool.name).toBe('list_open_pull_requests')
    expect(repositoryHost.listOpenPullRequests).toHaveBeenCalledWith(project.repositoryHost, 'orbita-api')
    expect(JSON.stringify(result)).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz0123456789')
  })

  it('should give no tool when the role, the token or the repository host is missing', () => {
    const project = buildProject(forgejo, ['orbita-api'])

    expect(buildService().service.tools(project, AgentRoleEnum.FINALIZER)).toEqual([])
    expect(buildService(false).service.tools(project, AgentRoleEnum.DEVELOPER)).toEqual([])
    expect(buildService().service.tools(buildProject(undefined, ['orbita-api']), AgentRoleEnum.DEVELOPER)).toEqual([])
  })

  it('should use the default repository when the project has a single repository', () => {
    const project = buildProject({ ...forgejo, defaultRepository: 'contexty' })

    expect(project.hostRepositories).toEqual(['contexty'])
  })

  it('should reject an Azure DevOps host without project and a token name outside the pattern', () => {
    expect(() => buildProject({ provider: RepositoryProviderEnum.AZURE_DEVOPS, organization: 'exemplo-org', tokenEnv: 'NIMBUS_ACCESS_TOKEN' })).toThrow()
    expect(() => buildProject({ ...forgejo, tokenEnv: 'DB_PASSWORD' })).toThrow()
  })
})
