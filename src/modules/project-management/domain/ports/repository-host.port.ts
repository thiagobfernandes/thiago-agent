import type { PullRequestType, RepositoryHostType } from '../types/repository-host.type.js'

export abstract class RepositoryHostPort {
  abstract isConfigured(repositoryHost: RepositoryHostType): boolean
  abstract listOpenPullRequests(repositoryHost: RepositoryHostType, repository: string): Promise<PullRequestType[]>
}
