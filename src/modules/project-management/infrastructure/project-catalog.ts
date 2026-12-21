import { isAbsolute } from 'node:path'
import { z } from 'zod'
import { AgentAccountEnum } from '../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import { ProjectCategoryEnum } from '../domain/enums/project-category.enum.js'
import { ProjectStatusEnum } from '../domain/enums/project-status.enum.js'
import { ProjectPriorityEnum } from '../domain/enums/project-priority.enum.js'
import { RepositoryAuthenticationEnum } from '../domain/enums/repository-authentication.enum.js'
import { RepositoryProviderEnum } from '../domain/enums/repository-provider.enum.js'
import { ACCESS_TOKEN_ENV_PATTERN } from './repository-host/repository-host-environment.schema.js'
export const catalog = z
  .array(
    z
      .strictObject({
        name: z.string().trim().min(1),
        slug: z.string(),
        taskPrefix: z.string(),
        category: z.enum(ProjectCategoryEnum),
        account: z.enum(AgentAccountEnum),
        status: z.enum(ProjectStatusEnum).default(ProjectStatusEnum.ACTIVE),
        priority: z.enum(ProjectPriorityEnum).default(ProjectPriorityEnum.MEDIUM),
        description: z.string().optional(),
        objectives: z.array(z.string()).default([]),
        repositoryUrl: z.string().optional(),
        workspacePath: z.string().refine(isAbsolute).optional(),
        knowledgeContext: z.string().optional(),
        aliases: z.array(z.string().trim().min(2)).optional(),
        repositories: z.array(z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/)).optional(),
        repositoryHost: z
          .strictObject({
            provider: z.enum(RepositoryProviderEnum),
            organization: z.string().trim().min(1),
            project: z.string().trim().min(1).optional(),
            baseUrl: z.url({ protocol: /^https$/ }).optional(),
            authentication: z.enum(RepositoryAuthenticationEnum).default(RepositoryAuthenticationEnum.ACCESS_TOKEN),
            tokenEnv: z.string().regex(ACCESS_TOKEN_ENV_PATTERN).optional(),
            defaultRepository: z
              .string()
              .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/)
              .optional(),
          })
          .refine((host) => host.provider !== RepositoryProviderEnum.AZURE_DEVOPS || Boolean(host.project), 'Azure DevOps exige project')
          .refine((host) => host.provider !== RepositoryProviderEnum.FORGEJO || Boolean(host.baseUrl), 'Forgejo exige baseUrl')
          .refine(
            (host) => host.authentication !== RepositoryAuthenticationEnum.GH_CLI || host.provider === RepositoryProviderEnum.GITHUB,
            'gh_cli só vale para GitHub',
          )
          .refine((host) => host.authentication === RepositoryAuthenticationEnum.GH_CLI || Boolean(host.tokenEnv), 'tokenEnv obrigatório')
          .optional(),
        settings: z.record(z.string(), z.unknown()).default({}),
        availableAgents: z
          .array(z.enum(AgentRoleEnum))
          .default([AgentRoleEnum.SUPERVISOR, AgentRoleEnum.DEVELOPER, AgentRoleEnum.REVIEWER, AgentRoleEnum.DOCUMENTATION, AgentRoleEnum.FINALIZER]),
        integrations: z
          .strictObject({ tbfernandes: z.strictObject({ projectId: z.uuid(), goalId: z.uuid().optional(), milestoneId: z.uuid().optional() }) })
          .optional(),
      })
      .transform(({ aliases, repositories, repositoryHost, ...project }) => ({
        ...project,
        settings: {
          ...project.settings,
          ...(aliases ? { aliases } : {}),
          ...(repositories ? { repositories } : {}),
          ...(repositoryHost ? { repositoryHost } : {}),
        },
      })),
  )
  .min(1)
