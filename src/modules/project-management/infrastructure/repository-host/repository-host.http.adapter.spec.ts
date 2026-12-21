import { RepositoryAuthenticationEnum } from '../../domain/enums/repository-authentication.enum.js'
import { RepositoryProviderEnum } from '../../domain/enums/repository-provider.enum.js'
import type { RepositoryHostType } from '../../domain/types/repository-host.type.js'
import { RepositoryHostHttpAdapter } from './repository-host.http.adapter.js'

const TOKEN = 'tok-super-secreto-123'

function buildAdapter(responseBody: unknown, status = 200) {
  vi.stubEnv('ORBITA_ACCESS_TOKEN', TOKEN)
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(responseBody), { status }))
  vi.stubGlobal('fetch', fetchMock)
  return { adapter: new RepositoryHostHttpAdapter(), fetchMock }
}

const forgejoHost: RepositoryHostType = {
  provider: RepositoryProviderEnum.FORGEJO,
  organization: 'exemplo',
  baseUrl: 'https://git.exemplo.com.br/',
  tokenEnv: 'ORBITA_ACCESS_TOKEN',
}

describe('RepositoryHostHttpAdapter', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('should list Forgejo pull requests with the token header when the project uses Forgejo', async () => {
    const { adapter, fetchMock } = buildAdapter([
      {
        number: 7,
        title: 'Ajusta login',
        html_url: 'https://git/pr/7',
        created_at: '2026-12-01',
        user: { login: 'ana' },
        head: { ref: 'feat/login' },
        base: { ref: 'main' },
      },
    ])

    const pullRequests = await adapter.listOpenPullRequests(forgejoHost, 'orbita-api')

    expect(fetchMock).toHaveBeenCalledWith(
      'https://git.exemplo.com.br/api/v1/repos/exemplo/orbita-api/pulls?state=open&limit=50',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: `token ${TOKEN}` }) }),
    )
    expect(pullRequests).toEqual([
      {
        id: '7',
        title: 'Ajusta login',
        author: 'ana',
        sourceBranch: 'feat/login',
        targetBranch: 'main',
        url: 'https://git/pr/7',
        draft: false,
        createdAt: '2026-12-01',
      },
    ])
  })

  it('should call Azure DevOps with basic auth and map active pull requests when the project uses Azure DevOps', async () => {
    const { adapter, fetchMock } = buildAdapter({
      value: [
        {
          pullRequestId: 42,
          title: 'Tela de recuperação',
          isDraft: true,
          creationDate: '2026-12-02',
          sourceRefName: 'refs/heads/feat/senha',
          targetRefName: 'refs/heads/develop',
          createdBy: { displayName: 'Thiago' },
          repository: { webUrl: 'https://dev.azure.com/exemplo-org/nimbus/_git/nimbus-telemetria' },
        },
      ],
    })

    const [pullRequest] = await adapter.listOpenPullRequests(
      { provider: RepositoryProviderEnum.AZURE_DEVOPS, organization: 'exemplo-org', project: 'nimbus', tokenEnv: 'ORBITA_ACCESS_TOKEN' },
      'nimbus-telemetria',
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'https://dev.azure.com/exemplo-org/nimbus/_apis/git/repositories/nimbus-telemetria/pullrequests?searchCriteria.status=active&$top=50&api-version=7.1',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: `Basic ${Buffer.from(':' + TOKEN).toString('base64')}` }) }),
    )
    expect(pullRequest).toMatchObject({ id: '42', sourceBranch: 'feat/senha', targetBranch: 'develop', draft: true })
    expect(pullRequest.url).toBe('https://dev.azure.com/exemplo-org/nimbus/_git/nimbus-telemetria/pullrequest/42')
  })

  it('should use the GitHub API with a bearer token when the project uses GitHub', async () => {
    const { adapter, fetchMock } = buildAdapter([])

    await adapter.listOpenPullRequests(
      { provider: RepositoryProviderEnum.GITHUB, organization: 'thiagobfernandes', tokenEnv: 'ORBITA_ACCESS_TOKEN' },
      'tbfernandes-software',
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.github.com/repos/thiagobfernandes/tbfernandes-software/pulls?state=open&per_page=50',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: `Bearer ${TOKEN}` }) }),
    )
  })

  it('should fail without exposing the token when the host rejects the request', async () => {
    const { adapter } = buildAdapter({ message: `bad token ${TOKEN}` }, 401)

    const failure = await adapter.listOpenPullRequests(forgejoHost, 'orbita-api').catch((error: unknown) => error)

    expect(String((failure as Error).message)).not.toContain(TOKEN)
    expect(JSON.stringify(failure)).not.toContain(TOKEN)
  })

  it('should report not configured and refuse to call when the token variable is empty', async () => {
    vi.stubEnv('ORBITA_ACCESS_TOKEN', '')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new RepositoryHostHttpAdapter()

    expect(adapter.isConfigured(forgejoHost)).toBe(false)
    await expect(adapter.listOpenPullRequests(forgejoHost, 'orbita-api')).rejects.toThrow()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('should read pull requests through the gh login without any token variable when the project uses gh_cli', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const adapter = new RepositoryHostHttpAdapter()
    const ghHost: RepositoryHostType = {
      provider: RepositoryProviderEnum.GITHUB,
      organization: 'thiagobfernandes',
      authentication: RepositoryAuthenticationEnum.GH_CLI,
    }

    expect(adapter.isConfigured(ghHost)).toBe(true)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
