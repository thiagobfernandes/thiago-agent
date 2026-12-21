import { buildBrazilianPhoneVariants, isSamePhone, normalizePhoneDigits } from './brazilian-phone.normalizer.js'

describe('brazilian phone normalizer', () => {
  it('should add the ninth digit variant when the mobile phone has 12 digits', () => {
    const phoneVariants = buildBrazilianPhoneVariants('554494449621')

    expect(phoneVariants).toEqual(['554494449621', '5544994449621'])
  })

  it('should add the variant without the ninth digit when the mobile phone has 13 digits', () => {
    const phoneVariants = buildBrazilianPhoneVariants('5544994449621')

    expect(phoneVariants).toEqual(['5544994449621', '554494449621'])
  })

  it('should keep only digits when the phone has a mask', () => {
    const normalizedPhone = normalizePhoneDigits('+55 44 9444-9621')

    expect(normalizedPhone).toBe('554494449621')
    expect(buildBrazilianPhoneVariants('+55 44 9444-9621')).toEqual(['554494449621', '5544994449621'])
  })

  it('should not add a variant when the phone is a landline', () => {
    const phoneVariants = buildBrazilianPhoneVariants('554434924110')

    expect(phoneVariants).toEqual(['554434924110'])
  })

  it('should not add a variant when the phone is from another country', () => {
    const phoneVariants = buildBrazilianPhoneVariants('14155552671')

    expect(phoneVariants).toEqual(['14155552671'])
  })

  it('should not add a variant when the phone is from ireland', () => {
    const phoneVariants = buildBrazilianPhoneVariants('351912345678')

    expect(phoneVariants).toEqual(['351912345678'])
  })

  it('should match both forms of the same mobile phone when comparing', () => {
    expect(isSamePhone('554494449621', '5544994449621')).toBe(true)
    expect(isSamePhone('5544994449621', '+55 44 9444-9621')).toBe(true)
  })

  it('should not match when the phones are different', () => {
    expect(isSamePhone('554494449621', '5544994170056')).toBe(false)
    expect(isSamePhone('', '')).toBe(false)
  })
})
