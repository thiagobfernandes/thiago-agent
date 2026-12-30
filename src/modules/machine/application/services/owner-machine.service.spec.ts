import type { MachineOperatorAgent } from '../../../agents/index.js'
import { MachineOperationStatusEnum as Status } from '../../domain/enums/machine-operation-status.enum.js'
import { MachineOperationInMemoryRepository } from '../../infrastructure/persistence/machine-operation.in-memory.repository.js'
import { MachineLock } from './machine-lock.js'
import { MACHINE_BUSY_REPLY, MACHINE_REPEATED_REPLY } from './machine-reply.builder.js'
import { OwnerMachineService } from './owner-machine.service.js'

const request = { eventKey: 'message-1', requesterId: 'owner', instruction: 'instalar o htop', originalMessage: 'instala o htop', history: [] }

function buildService(output = 'Instalei o htop.') {
  const repository = new MachineOperationInMemoryRepository()
  const operator = { execute: vi.fn(async () => ({ output })) }
  const lock = new MachineLock()
  return { service: new OwnerMachineService(operator as unknown as MachineOperatorAgent, repository, lock), repository, operator, lock }
}

describe('OwnerMachineService', () => {
  afterEach(() => vi.useRealTimers())

  it('answers a redelivery with the same report, without running again', async () => {
    const { service, operator } = buildService()
    expect(await service.operate(request)).toBe('Instalei o htop.')
    expect(await service.operate(request)).toBe('Instalei o htop.')
    expect(operator.execute).toHaveBeenCalledTimes(1)
  })

  it('does not repeat the commands after the app fell in the middle', async () => {
    const { service, repository, operator } = buildService()
    await service.operate(request)
    Object.assign(repository.rows[0], { status: Status.RUNNING, report: undefined })
    expect(await service.operate(request)).toBe(MACHINE_REPEATED_REPLY)
    expect(operator.execute).toHaveBeenCalledTimes(1)
  })

  it('replies instead of throwing when the operator fails or the ledger cannot record the end', async () => {
    const { service, repository, operator } = buildService()
    vi.spyOn(repository, 'transition').mockRejectedValue(new Error('banco fora do ar'))
    expect(await service.operate(request)).toBe('Instalei o htop.')
    operator.execute.mockRejectedValue(new Error('caiu'))
    expect(await service.operate({ ...request, eventKey: 'message-2' })).toContain('Parte dele pode ter sido feita')
  })

  it('runs one request at a time and says nothing was done when the wait is too long', async () => {
    vi.useFakeTimers()
    const { service, operator, lock } = buildService()
    await lock.acquire(0)
    const reply = service.operate(request)
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    expect(await reply).toBe(MACHINE_BUSY_REPLY)
    expect(operator.execute).not.toHaveBeenCalled()
  })

  it('only finds a proposal while its question is still the last thing on the screen', async () => {
    const report = 'Achei 3 pastas velhas. Quer que eu apague?'
    const { service } = buildService(report)
    await service.operate(request)
    expect(await service.findOpenProposal('owner', report)).toBe(report)
    expect(await service.findOpenProposal('owner', 'Quer que eu reinicie?')).toBeUndefined()
    expect(await service.findOpenProposal('outro', report)).toBeUndefined()
  })
})

describe('MachineLock', () => {
  it('hands the turn to who is waiting, in order', async () => {
    const lock = new MachineLock()
    const order: string[] = []
    await lock.acquire(0)
    const first = lock.acquire(1000).then(() => order.push('first'))
    const second = lock.acquire(1000).then(() => order.push('second'))
    lock.release()
    await first
    expect(order).toEqual(['first'])
    lock.release()
    await second
    expect(order).toEqual(['first', 'second'])
  })
})
