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
  // A entrega é do próprio NOUS (o repositório que está rodando): dá para subir com "sobe <código>".
  selfRepository: boolean
}

export type PrepareTaskWorkspacePropsType = {
  repositoryPath: string
  taskCode: string
}

export type DeliverTaskWorkspacePropsType = {
  taskCode: string
  title: string
}
