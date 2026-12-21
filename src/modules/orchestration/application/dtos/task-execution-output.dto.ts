import type { DeveloperAttachmentType, DeveloperMessageType, ReviewIssueType } from '../../../agents/index.js'
import { extractOpenReviewIssues, hasBlockingQuestions } from '../workflows/task-execution.workflow.js'
import type { TaskExecutionStateType } from '../workflows/task-execution.state.js'

export class TaskExecutionOutputDTO {
  taskId!: string
  finalMessage!: string
  awaitingAnswers!: boolean
  reviewApproved?: boolean
  reviewRounds!: number
  changedFiles!: string[]
  updatedDocumentationFiles!: string[]
  openReviewIssues!: ReviewIssueType[]
  attachments!: DeveloperAttachmentType[]
  messages!: DeveloperMessageType[]
  totalCostUsd!: number

  static stored(taskId: string, finalMessage: string, totalCostUsd = 0, reviewApproved?: boolean): TaskExecutionOutputDTO {
    return Object.assign(new TaskExecutionOutputDTO(), {
      taskId,
      finalMessage,
      totalCostUsd,
      reviewApproved,
      awaitingAnswers: false,
      reviewRounds: 0,
      changedFiles: [],
      updatedDocumentationFiles: [],
      openReviewIssues: [],
      attachments: [],
      messages: [],
    })
  }

  static fromState(taskExecutionState: TaskExecutionStateType): TaskExecutionOutputDTO {
    const taskExecutionOutputDTO = new TaskExecutionOutputDTO()
    taskExecutionOutputDTO.taskId = taskExecutionState.taskId
    taskExecutionOutputDTO.finalMessage = taskExecutionState.finalMessage
    taskExecutionOutputDTO.awaitingAnswers = hasBlockingQuestions(taskExecutionState)
    taskExecutionOutputDTO.reviewApproved = taskExecutionState.reviewVerdict?.approved
    taskExecutionOutputDTO.reviewRounds = taskExecutionState.reviewRounds
    taskExecutionOutputDTO.changedFiles = taskExecutionState.developerReport?.changedFiles ?? []
    taskExecutionOutputDTO.updatedDocumentationFiles = taskExecutionState.documentationReport?.updatedFiles ?? []
    taskExecutionOutputDTO.openReviewIssues = extractOpenReviewIssues(taskExecutionState)
    taskExecutionOutputDTO.attachments = taskExecutionState.developerReport?.attachments ?? []
    taskExecutionOutputDTO.messages = taskExecutionState.developerReport?.messages ?? []
    taskExecutionOutputDTO.totalCostUsd = taskExecutionState.totalCostUsd
    return taskExecutionOutputDTO
  }
}
