import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { SelfDeployerPort } from '../../domain/ports/self-deployer.port.js'
import { ConsumeSelfDeployResultUseCase } from './consume-self-deploy-result.use-case.js'
import { DeploySelfUseCase } from './deploy-self.use-case.js'

function buildDeployer(succeeded: boolean, output = '') {
  return { deploy: vi.fn(async () => ({ succeeded, output })), consumeLastResult: vi.fn(async () => 'OK: nous/nous-040 no ar') }
}

describe('DeploySelfUseCase', () => {
  it('should schedule the deploy of a nous/<code> branch', async () => {
    const selfDeployer = buildDeployer(true, 'Deploy de nous/nous-040 agendado.')

    expect(await new DeploySelfUseCase(selfDeployer as unknown as SelfDeployerPort).execute('nous/nous-040')).toEqual({ restartScheduled: true })
    expect(selfDeployer.deploy).toHaveBeenCalledWith('nous/nous-040')
  })

  it('should refuse any other branch before calling the script', async () => {
    const selfDeployer = buildDeployer(true)

    await expect(new DeploySelfUseCase(selfDeployer as unknown as SelfDeployerPort).execute('main; rm -rf /')).rejects.toBeInstanceOf(DomainException)
    expect(selfDeployer.deploy).not.toHaveBeenCalled()
  })

  it('should return the tail of the script output when the deploy could not start', async () => {
    const selfDeployer = buildDeployer(false, 'o app não está rodando pelo pm2')

    expect(await new DeploySelfUseCase(selfDeployer as unknown as SelfDeployerPort).execute('nous/nous-040')).toEqual({
      restartScheduled: false,
      failureReason: 'o app não está rodando pelo pm2',
    })
  })

  it('should hand over the last deploy result', async () => {
    expect(await new ConsumeSelfDeployResultUseCase(buildDeployer(true) as unknown as SelfDeployerPort).execute()).toBe('OK: nous/nous-040 no ar')
  })
})
