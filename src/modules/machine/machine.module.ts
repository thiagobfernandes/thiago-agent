import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { OutboxModule } from '../../shared/outbox/index.js'
import { AgentsModule } from '../agents/index.js'
import { MachineLock } from './application/services/machine-lock.js'
import { OwnerMachineService } from './application/services/owner-machine.service.js'
import { TeamMachineService } from './application/services/team-machine.service.js'
import { MachineOperationRepositoryPort } from './domain/ports/machine-operation.repository.port.js'
import { MachineWorkspacePort } from './domain/ports/machine-workspace.port.js'
import { HermesAgentToolProvider } from './infrastructure/hermes.agent-tool.provider.js'
import { NodeModulesMachineWorkspaceAdapter } from './infrastructure/node-modules.machine-workspace.adapter.js'
import { MachineOperationOrmEntity } from './infrastructure/persistence/machine-operation.orm-entity.js'
import { MachineOperationTypeormRepository } from './infrastructure/persistence/machine-operation.typeorm.repository.js'

@Module({
  imports: [TypeOrmModule.forFeature([MachineOperationOrmEntity]), AgentsModule, OutboxModule],
  providers: [
    // Uma instância só: o pedido do dono e o da equipe disputam a mesma vez.
    MachineLock,
    OwnerMachineService,
    TeamMachineService,
    HermesAgentToolProvider,
    { provide: MachineOperationRepositoryPort, useClass: MachineOperationTypeormRepository },
    { provide: MachineWorkspacePort, useClass: NodeModulesMachineWorkspaceAdapter },
  ],
  exports: [OwnerMachineService, TeamMachineService],
})
export class MachineModule {}
