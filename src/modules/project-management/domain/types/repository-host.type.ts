import type { RepositoryAuthenticationEnum } from '../enums/repository-authentication.enum.js'
import type { RepositoryProviderEnum } from '../enums/repository-provider.enum.js'

export type RepositoryHostType = {
  provider: RepositoryProviderEnum
  organization: string
  project?: string
  baseUrl?: string
  authentication?: RepositoryAuthenticationEnum
  tokenEnv?: string
  defaultRepository?: string
}

export type PullRequestType = {
  id: string
  title: string
  author: string
  sourceBranch: string
  targetBranch: string
  url: string
  draft: boolean
  createdAt: string
}
