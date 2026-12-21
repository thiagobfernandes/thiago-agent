import { ProjectReportPeriodEnum } from '../../domain/enums/project-report-period.enum.js'

export type BuildProjectReportDTO = {
  period: ProjectReportPeriodEnum
  projectSlug?: string
  agentRole?: string
  now?: Date
}
