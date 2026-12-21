const NON_DIGIT_PATTERN = /\D/g
const BRAZIL_COUNTRY_CODE = '55'
const AREA_CODE_LENGTH = 2
const PREFIX_LENGTH = BRAZIL_COUNTRY_CODE.length + AREA_CODE_LENGTH
const PHONE_WITHOUT_NINTH_DIGIT_LENGTH = 12
const PHONE_WITH_NINTH_DIGIT_LENGTH = 13
const NINTH_DIGIT = '9'
const MOBILE_FIRST_DIGITS = ['6', '7', '8', '9']

export function normalizePhoneDigits(phone: string): string {
  return phone.replace(NON_DIGIT_PATTERN, '')
}

// Celular BR pode estar registrado no WhatsApp com ou sem o nono dígito: as duas formas representam o mesmo número.
export function buildBrazilianPhoneVariants(phone: string): string[] {
  const normalizedPhone = normalizePhoneDigits(phone)
  const alternativePhone = buildAlternativeBrazilianMobile(normalizedPhone)
  return alternativePhone ? [normalizedPhone, alternativePhone] : [normalizedPhone]
}

export function isSamePhone(firstPhone: string, secondPhone: string): boolean {
  const secondPhoneVariants = buildBrazilianPhoneVariants(secondPhone)
  return buildBrazilianPhoneVariants(firstPhone).some((phoneVariant) => phoneVariant.length > 0 && secondPhoneVariants.includes(phoneVariant))
}

function buildAlternativeBrazilianMobile(normalizedPhone: string): string | undefined {
  if (!normalizedPhone.startsWith(BRAZIL_COUNTRY_CODE)) return undefined
  const prefix = normalizedPhone.slice(0, PREFIX_LENGTH)
  const localNumber = normalizedPhone.slice(PREFIX_LENGTH)
  if (normalizedPhone.length === PHONE_WITHOUT_NINTH_DIGIT_LENGTH && MOBILE_FIRST_DIGITS.includes(localNumber[0])) {
    return `${prefix}${NINTH_DIGIT}${localNumber}`
  }
  if (normalizedPhone.length === PHONE_WITH_NINTH_DIGIT_LENGTH && localNumber[0] === NINTH_DIGIT && MOBILE_FIRST_DIGITS.includes(localNumber[1])) {
    return `${prefix}${localNumber.slice(1)}`
  }
  return undefined
}
