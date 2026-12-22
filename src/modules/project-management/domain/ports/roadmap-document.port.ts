export abstract class RoadmapDocumentPort {
  abstract read(workspacePath: string, documentPath: string): Promise<string>
  abstract write(workspacePath: string, documentPath: string, content: string): Promise<void>
}
