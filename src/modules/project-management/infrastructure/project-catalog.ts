import { isAbsolute } from 'node:path'
import { z } from 'zod'
import { AgentAccountEnum } from '../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import { ProjectCategoryEnum } from '../domain/enums/project-category.enum.js'
import { ProjectStatusEnum } from '../domain/enums/project-status.enum.js'
import { ProjectPriorityEnum } from '../domain/enums/project-priority.enum.js'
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
        settings: z.record(z.string(), z.unknown()).default({}),
        availableAgents: z
          .array(z.enum(AgentRoleEnum))
          .default([AgentRoleEnum.SUPERVISOR, AgentRoleEnum.DEVELOPER, AgentRoleEnum.REVIEWER, AgentRoleEnum.DOCUMENTATION, AgentRoleEnum.FINALIZER]),
        integrations: z
          .strictObject({ tbfernandes: z.strictObject({ projectId: z.uuid(), goalId: z.uuid().optional(), milestoneId: z.uuid().optional() }) })
          .optional(),
      })
      .transform(({ aliases, repositories, ...project }) => ({
        ...project,
        settings: { ...project.settings, ...(aliases ? { aliases } : {}), ...(repositories ? { repositories } : {}) },
      })),
  )
  .min(1)
