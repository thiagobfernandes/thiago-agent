import { Injectable } from '@nestjs/common'
import { readFile } from 'node:fs/promises'
import { ProjectCatalogPort } from '../domain/ports/project-catalog.port.js'
import { ProjectEntity } from '../domain/entities/project.entity.js'
import { catalog } from './project-catalog.js'

@Injectable()
export class LocalProjectCatalog extends ProjectCatalogPort {
  async entries() {
    try {
      const data = catalog.parse(JSON.parse(await readFile('projects.local.json', 'utf8')))
      return data.map((project) => ProjectEntity.create(project))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw new Error('Catálogo local inválido')
    }
  }
}
