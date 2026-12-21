import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { RegisterContactUseCase } from './application/use-cases/register-contact.use-case.js'
import { ContactRepositoryPort } from './domain/ports/contact.repository.port.js'
import { ContactOrmEntity } from './infrastructure/persistence/contact.orm-entity.js'
import { ContactTypeormRepository } from './infrastructure/persistence/contact.typeorm.repository.js'

@Module({
  imports: [TypeOrmModule.forFeature([ContactOrmEntity])],
  providers: [RegisterContactUseCase, { provide: ContactRepositoryPort, useClass: ContactTypeormRepository }],
  exports: [RegisterContactUseCase],
})
export class ContactsModule {}
