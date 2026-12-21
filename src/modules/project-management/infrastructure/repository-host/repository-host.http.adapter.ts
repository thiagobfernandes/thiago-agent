import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Injectable } from '@nestjs/common'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { RepositoryAuthenticationEnum } from '../../domain/enums/repository-authentication.enum.js'
import { RepositoryProviderEnum } from '../../domain/enums/repository-provider.enum.js'
import { RepositoryHostPort } from '../../domain/ports/repository-host.port.js'
import type { PullRequestType, RepositoryHostType } from '../../domain/types/repository-host.type.js'
import { ACCESS_TOKEN_ENV_PATTERN, RepositoryHostEnvironmentSchema } from './repository-host-environment.schema.js'

const PULL_REQUEST_LIMIT = 50
const GITHUB_API_URL = 'https://api.github.com'
const AZURE_DEVOPS_URL = 'https://dev.azure.com'
const GH_OUTPUT_LIMIT = 2_000_000
const runFile = promisify(execFile)

type HostRequestType = { url: string; authorization: string; headers?: Record<string, string> }
type ForgejoPullRequestType = {
  number: number
  title: string
  html_url: string
  draft?: boolean
  created_at: string
  user?: { login?: string }
  head?: { ref?: string }
  base?: { ref?: string }
}
type AzurePullRequestType = {
  pullRequestId: number
  title: string
  isDraft?: boolean
  creationDate: string
  sourceRefName?: string
  targetRefName?: string
  createdBy?: { displayName?: string }
  repository?: { webUrl?: string }
}

// Só leitura. O token sai do .env pelo nome declarado no catálogo e nunca volta em retorno, erro ou log.
@Injectable()
export class RepositoryHostHttpAdapter extends RepositoryHostPort {
  private readonly environment = createEnvironment(RepositoryHostEnvironmentSchema)

  isConfigured(repositoryHost: RepositoryHostType): boolean {
    return isGhCli(repositoryHost) || Boolean(this.findToken(repositoryHost))
  }

  async listOpenPullRequests(repositoryHost: RepositoryHostType, repository: string): Promise<PullRequestType[]> {
    if (isGhCli(repositoryHost))
      return mapPullRequests(repositoryHost.provider, await this.requestWithGhCli(repositoryHost, repository)).slice(0, PULL_REQUEST_LIMIT)
    const token = this.findTokenOrFail(repositoryHost)
    const hostRequest = buildPullRequestsRequest(repositoryHost, repository, token)
    const body = await this.requestJson(hostRequest)
    return mapPullRequests(repositoryHost.provider, body).slice(0, PULL_REQUEST_LIMIT)
  }

  // Usa o login que o gh já guarda no keyring do dono: nenhum token passa pelo NOUS nem pelo .env.
  private async requestWithGhCli(repositoryHost: RepositoryHostType, repository: string): Promise<unknown> {
    const path = `repos/${encodeURIComponent(repositoryHost.organization)}/${encodeURIComponent(repository)}/pulls?state=open&per_page=${PULL_REQUEST_LIMIT}`
    const { stdout } = await runFile('gh', ['api', '--method', 'GET', path], {
      timeout: this.environment.REPOSITORY_HOST_TIMEOUT_MS,
      maxBuffer: GH_OUTPUT_LIMIT,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' },
    }).catch(() => {
      throw new DomainException('list-pull-requests', 'host unavailable', 'gh api failed; check gh auth status', ExceptionStatusEnum.INTERNAL)
    })
    return JSON.parse(stdout)
  }

  private findToken(repositoryHost: RepositoryHostType): string | undefined {
    if (!repositoryHost.tokenEnv || !ACCESS_TOKEN_ENV_PATTERN.test(repositoryHost.tokenEnv)) return undefined
    const token = this.environment[repositoryHost.tokenEnv]
    return typeof token === 'string' && token.length > 0 ? token : undefined
  }

  private findTokenOrFail(repositoryHost: RepositoryHostType): string {
    const token = this.findToken(repositoryHost)
    if (!token)
      throw new DomainException(
        'list-pull-requests',
        'missing credential',
        `${repositoryHost.tokenEnv ?? 'tokenEnv'} is not set`,
        ExceptionStatusEnum.UNPROCESSABLE,
      )
    return token
  }

  private async requestJson(hostRequest: HostRequestType): Promise<unknown> {
    const response = await fetch(hostRequest.url, {
      headers: { Accept: 'application/json', Authorization: hostRequest.authorization, ...hostRequest.headers },
      signal: AbortSignal.timeout(this.environment.REPOSITORY_HOST_TIMEOUT_MS),
    }).catch(() => {
      throw new DomainException('list-pull-requests', 'host unavailable', 'repository host did not answer', ExceptionStatusEnum.INTERNAL)
    })
    if (!response.ok)
      throw new DomainException('list-pull-requests', 'host rejected', `repository host answered ${response.status}`, ExceptionStatusEnum.INTERNAL)
    return response.json()
  }
}

function isGhCli(repositoryHost: RepositoryHostType): boolean {
  return repositoryHost.authentication === RepositoryAuthenticationEnum.GH_CLI
}

function buildPullRequestsRequest(repositoryHost: RepositoryHostType, repository: string, token: string): HostRequestType {
  const organization = encodeURIComponent(repositoryHost.organization)
  const repositoryName = encodeURIComponent(repository)
  if (repositoryHost.provider === RepositoryProviderEnum.FORGEJO)
    return {
      url: `${trimSlash(repositoryHost.baseUrl ?? '')}/api/v1/repos/${organization}/${repositoryName}/pulls?state=open&limit=${PULL_REQUEST_LIMIT}`,
      authorization: `token ${token}`,
    }
  if (repositoryHost.provider === RepositoryProviderEnum.GITHUB)
    return {
      url: `${trimSlash(repositoryHost.baseUrl ?? GITHUB_API_URL)}/repos/${organization}/${repositoryName}/pulls?state=open&per_page=${PULL_REQUEST_LIMIT}`,
      authorization: `Bearer ${token}`,
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    }
  const azureProject = encodeURIComponent(repositoryHost.project ?? '')
  return {
    url: `${trimSlash(repositoryHost.baseUrl ?? AZURE_DEVOPS_URL)}/${organization}/${azureProject}/_apis/git/repositories/${repositoryName}/pullrequests?searchCriteria.status=active&$top=${PULL_REQUEST_LIMIT}&api-version=7.1`,
    authorization: `Basic ${Buffer.from(':' + token).toString('base64')}`,
  }
}

function mapPullRequests(provider: RepositoryProviderEnum, body: unknown): PullRequestType[] {
  if (provider === RepositoryProviderEnum.AZURE_DEVOPS) return ((body as { value?: AzurePullRequestType[] }).value ?? []).map(mapAzurePullRequest)
  return (Array.isArray(body) ? (body as ForgejoPullRequestType[]) : []).map(mapForgejoPullRequest)
}

function mapForgejoPullRequest(pullRequest: ForgejoPullRequestType): PullRequestType {
  return {
    id: String(pullRequest.number),
    title: pullRequest.title,
    author: pullRequest.user?.login ?? '',
    sourceBranch: pullRequest.head?.ref ?? '',
    targetBranch: pullRequest.base?.ref ?? '',
    url: pullRequest.html_url,
    draft: Boolean(pullRequest.draft),
    createdAt: pullRequest.created_at,
  }
}

function mapAzurePullRequest(pullRequest: AzurePullRequestType): PullRequestType {
  return {
    id: String(pullRequest.pullRequestId),
    title: pullRequest.title,
    author: pullRequest.createdBy?.displayName ?? '',
    sourceBranch: stripRefPrefix(pullRequest.sourceRefName),
    targetBranch: stripRefPrefix(pullRequest.targetRefName),
    url: pullRequest.repository?.webUrl ? `${pullRequest.repository.webUrl}/pullrequest/${pullRequest.pullRequestId}` : '',
    draft: Boolean(pullRequest.isDraft),
    createdAt: pullRequest.creationDate,
  }
}

function stripRefPrefix(refName = ''): string {
  return refName.replace(/^refs\/heads\//, '')
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '')
}
