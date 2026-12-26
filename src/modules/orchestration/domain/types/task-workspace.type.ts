export type TaskWorkspaceType = {
  path: string
  branch: string
  base: string
  repositoryPath: string
}

export type TaskDeliveryType = {
  branch: string
  committed: boolean
  commitSha?: string
}

export type PrepareTaskWorkspacePropsType = {
  repositoryPath: string
  taskCode: string
}

export type DeliverTaskWorkspacePropsType = {
  taskCode: string
  title: string
}
