import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import type { ContactEntity } from '../../domain/entities/contact.entity.js'
import type { ContactRepositoryPort } from '../../domain/ports/contact.repository.port.js'
import { RegisterContactUseCase } from './register-contact.use-case.js'

function buildUseCase() {
  const contactRepository = { saveByPhone: vi.fn(async (_contactEntity: ContactEntity) => undefined) }
  return { contactRepository, registerContactUseCase: new RegisterContactUseCase(contactRepository as unknown as ContactRepositoryPort) }
}

describe('RegisterContactUseCase', () => {
  it('should save the contact by phone with the trimmed name', async () => {
    const { contactRepository, registerContactUseCase } = buildUseCase()

    await registerContactUseCase.execute({ phone: '5511999999999', name: ' Ana ' })

    expect(contactRepository.saveByPhone.mock.calls[0][0].toProps()).toMatchObject({ phone: '5511999999999', name: 'Ana' })
  })

  it('should leave the name empty when it has only spaces', async () => {
    const { contactRepository, registerContactUseCase } = buildUseCase()

    await registerContactUseCase.execute({ phone: '5511999999999', name: '  ' })

    expect(contactRepository.saveByPhone.mock.calls[0][0].name).toBeUndefined()
  })

  it('should reject and save nothing when the phone is not a number', async () => {
    const { contactRepository, registerContactUseCase } = buildUseCase()

    await expect(registerContactUseCase.execute({ phone: '123@lid' })).rejects.toBeInstanceOf(DomainException)
    expect(contactRepository.saveByPhone).not.toHaveBeenCalled()
  })
})
