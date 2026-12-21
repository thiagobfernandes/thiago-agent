import { WhatsAppEnvironmentAccessPolicyAdapter } from './whatsapp-environment.access-policy.adapter.js'

const PAULO_PHONE = '554494449621'
const PAULO_PHONE_WITH_NINTH_DIGIT = '5544994449621'
const OWNER_PHONE = '5544994170056'
const OWNER_PHONE_WITHOUT_NINTH_DIGIT = '554494170056'

function buildAccessPolicy(environment: { ownerPhone?: string; protectedPhones?: string }) {
  vi.stubEnv('WHATSAPP_ALLOWED_PHONES', '5511999999999')
  vi.stubEnv('WHATSAPP_OWNER_PHONE', environment.ownerPhone ?? '')
  vi.stubEnv('WHATSAPP_PROTECTED_PHONES', environment.protectedPhones ?? '')
  return new WhatsAppEnvironmentAccessPolicyAdapter()
}

describe('WhatsAppEnvironmentAccessPolicyAdapter', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('should protect the owner with and without the ninth digit when the protected phones list is empty', () => {
    const accessPolicy = buildAccessPolicy({ ownerPhone: OWNER_PHONE })

    expect(accessPolicy.isProtectedRecipient(OWNER_PHONE)).toBe(true)
    expect(accessPolicy.isProtectedRecipient(OWNER_PHONE_WITHOUT_NINTH_DIGIT)).toBe(true)
    expect(accessPolicy.isProtectedRecipient(PAULO_PHONE)).toBe(false)
  })

  it('should protect the form with the ninth digit when the list has the form without it', () => {
    const accessPolicy = buildAccessPolicy({ ownerPhone: OWNER_PHONE, protectedPhones: PAULO_PHONE })

    expect(accessPolicy.isProtectedRecipient(PAULO_PHONE)).toBe(true)
    expect(accessPolicy.isProtectedRecipient(PAULO_PHONE_WITH_NINTH_DIGIT)).toBe(true)
    expect(accessPolicy.isProtectedRecipient(OWNER_PHONE)).toBe(true)
  })

  it('should protect the form without the ninth digit when the list has the form with it', () => {
    const accessPolicy = buildAccessPolicy({ protectedPhones: `5511888888888,${PAULO_PHONE_WITH_NINTH_DIGIT}` })

    expect(accessPolicy.isProtectedRecipient(PAULO_PHONE)).toBe(true)
  })

  it('should not protect the phone when it is neither in the list nor the owner', () => {
    const accessPolicy = buildAccessPolicy({ ownerPhone: OWNER_PHONE, protectedPhones: PAULO_PHONE })

    expect(accessPolicy.isProtectedRecipient('5544988887777')).toBe(false)
  })

  it('should not protect anyone when the owner phone and the protected phones list are empty', () => {
    const accessPolicy = buildAccessPolicy({})

    expect(accessPolicy.isProtectedRecipient(OWNER_PHONE)).toBe(false)
    expect(accessPolicy.isProtectedRecipient(PAULO_PHONE)).toBe(false)
  })

  it('should not recognize anyone as owner when the owner phone is empty', () => {
    const accessPolicy = buildAccessPolicy({ protectedPhones: PAULO_PHONE })

    expect(accessPolicy.isOwner(OWNER_PHONE)).toBe(false)
  })

  it('should recognize the owner with and without the ninth digit when the owner phone is set', () => {
    const accessPolicy = buildAccessPolicy({ ownerPhone: OWNER_PHONE })

    expect(accessPolicy.isOwner(OWNER_PHONE)).toBe(true)
    expect(accessPolicy.isOwner(OWNER_PHONE_WITHOUT_NINTH_DIGIT)).toBe(true)
    expect(accessPolicy.isOwner(PAULO_PHONE)).toBe(false)
  })

  it('should allow only the listed sender, with and without the ninth digit', () => {
    const accessPolicy = buildAccessPolicy({})

    expect(accessPolicy.isAllowedSender('5511999999999')).toBe(true)
    expect(accessPolicy.isAllowedSender('551199999999')).toBe(true)
    expect(accessPolicy.isAllowedSender(PAULO_PHONE)).toBe(false)
  })
})
