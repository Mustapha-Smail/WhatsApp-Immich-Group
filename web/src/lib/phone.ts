/** Country dialing codes. The first four are the family's usual countries and are listed first. */
export const TOP_COUNTRIES = ['FR', 'DZ', 'BE', 'CA'] as const

const DIAL_CODES: Record<string, string> = {
  FR: '33', DZ: '213', BE: '32', CA: '1',
  AE: '971', AR: '54', AT: '43', AU: '61', BA: '387', BF: '226', BG: '359', BH: '973', BJ: '229', BR: '55',
  CD: '243', CG: '242', CH: '41', CI: '225', CL: '56', CM: '237', CN: '86', CO: '57', CY: '357', CZ: '420',
  DE: '49', DK: '45', DJ: '253', EG: '20', ES: '34', FI: '358', GA: '241', GB: '44', GF: '594', GN: '224',
  GP: '590', GR: '30', HR: '385', HU: '36', ID: '62', IE: '353', IL: '972', IN: '91', IQ: '964', IR: '98',
  IS: '354', IT: '39', JO: '962', JP: '81', KM: '269', KR: '82', KW: '965', LB: '961', LU: '352', LY: '218',
  MA: '212', MC: '377', MG: '261', ML: '223', MQ: '596', MR: '222', MT: '356', MU: '230', MX: '52', MY: '60',
  NC: '687', NE: '227', NG: '234', NL: '31', NO: '47', NZ: '64', OM: '968', PE: '51', PF: '689', PH: '63',
  PK: '92', PL: '48', PS: '970', PT: '351', QA: '974', RE: '262', RO: '40', RS: '381', RU: '7', SA: '966',
  SE: '46', SG: '65', SI: '386', SK: '421', SN: '221', SY: '963', TD: '235', TG: '228', TH: '66', TN: '216',
  TR: '90', UA: '380', US: '1', VN: '84', YT: '262', ZA: '27',
}

// Numbers that share a dialing code: which country an existing number is shown under.
const PREFERRED_FOR_CODE: Record<string, string> = { '1': 'CA', '262': 'RE', '7': 'RU' }

// Italian numbers keep their leading 0 after the country code; everywhere else the trunk 0 is dropped.
const KEEPS_LEADING_ZERO = new Set(['IT', 'MC'])

const names = new Intl.DisplayNames(['fr'], { type: 'region' })

export interface Country { iso: string; name: string; dial: string; flag: string }

export function flag(iso: string) {
  return String.fromCodePoint(...[...iso.toUpperCase()].map(c => 0x1f1a5 + c.charCodeAt(0)))
}

export const COUNTRIES: Country[] = Object.entries(DIAL_CODES)
  .map(([iso, dial]) => ({ iso, dial, name: names.of(iso) ?? iso, flag: flag(iso) }))
  .sort((a, b) => a.name.localeCompare(b.name, 'fr'))

export const countryByIso = (iso: string) => COUNTRIES.find(c => c.iso === iso) ?? COUNTRIES.find(c => c.iso === 'FR')!

/** Number typed in the national format (06 12 34 56 78) or with the code (+33 6…, 0033 6…) -> +33612345678. */
export function toInternational(national: string, iso: string): string | null {
  const raw = national.trim()
  if (!raw) return null
  const digits = raw.replace(/[\s.()/-]/g, '')
  if (digits.startsWith('+')) return /^\+\d{8,15}$/.test(digits) ? digits : null
  if (digits.startsWith('00')) return /^00\d{8,15}$/.test(digits) ? `+${digits.slice(2)}` : null
  if (!/^\d+$/.test(digits)) return null
  const local = KEEPS_LEADING_ZERO.has(iso) ? digits : digits.replace(/^0/, '')
  const full = `${countryByIso(iso).dial}${local}`
  return full.length >= 8 && full.length <= 15 ? `+${full}` : null
}

/** +33612345678 -> { iso: 'FR', national: '612345678' }, matching the longest dialing code. */
export function splitInternational(phone: string | null): { iso: string; national: string } {
  const digits = (phone ?? '').replace(/[^\d+]/g, '').replace(/^00/, '+')
  if (!digits.startsWith('+')) return { iso: 'FR', national: phone ?? '' }
  const number = digits.slice(1)
  for (const length of [3, 2, 1]) {
    const code = number.slice(0, length)
    const matches = COUNTRIES.filter(c => c.dial === code)
    if (matches.length) {
      const iso = PREFERRED_FOR_CODE[code] ?? (matches.find(m => TOP_COUNTRIES.includes(m.iso as never)) ?? matches[0]).iso
      return { iso, national: number.slice(length) }
    }
  }
  return { iso: 'FR', national: phone ?? '' }
}

/** +33612345678 -> "+33 6 12 34 56 78" (pairs after the code, readable enough for every country). */
export function formatInternational(phone: string | null) {
  if (!phone) return ''
  const { iso, national } = splitInternational(phone)
  const dial = countryByIso(iso).dial
  const head = national.length % 2 ? national.slice(0, 1) : national.slice(0, 2)
  const pairs = national.slice(head.length).match(/.{1,2}/g) ?? []
  return `+${dial} ${[head, ...pairs].filter(Boolean).join(' ')}`
}
