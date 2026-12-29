import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ComplementIdeaUseCase } from './application/use-cases/complement-idea.use-case.js'
import { ListIdeasUseCase } from './application/use-cases/list-ideas.use-case.js'
import { RegisterIdeaUseCase } from './application/use-cases/register-idea.use-case.js'
import { SearchIdeasUseCase } from './application/use-cases/search-ideas.use-case.js'
import { IdeaRepositoryPort } from './domain/ports/idea.repository.port.js'
import { IdeaOrmEntity } from './infrastructure/persistence/idea.orm-entity.js'
import { IdeaTypeormRepository } from './infrastructure/persistence/idea.typeorm.repository.js'

const useCases = [RegisterIdeaUseCase, ListIdeasUseCase, SearchIdeasUseCase, ComplementIdeaUseCase]

@Module({
  imports: [TypeOrmModule.forFeature([IdeaOrmEntity])],
  providers: [...useCases, { provide: IdeaRepositoryPort, useClass: IdeaTypeormRepository }],
  exports: [...useCases],
})
export class IdeasModule {}
