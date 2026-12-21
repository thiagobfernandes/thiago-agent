import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import type { ExecutionPlanType } from '../supervisor/supervisor.types.js'
import { LearningPathArchitectDefinition } from './learning-path-architect.definition.js'

export type LearningPathArchitectInputType = { request: string; executionPlan: ExecutionPlanType }
export type LearningRoadmapReportType = AgentOutputType<typeof LearningPathArchitectDefinition>
