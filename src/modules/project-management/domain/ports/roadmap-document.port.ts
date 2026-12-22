export abstract class RoadmapDocumentPort {
  abstract read(workspacePath: string, documentPath: string): Promise<string>
  // Cria um arquivo novo; nunca sobrescreve (devolve false se já existir).
  abstract create(workspacePath: string, documentPath: string, content: string): Promise<boolean>
  abstract write(workspacePath: string, documentPath: string, content: string): Promise<void>
}
