// Delivery estimate from a PIN code, for the product page and for Sylvie. Made up but consistent:
// metro cities are quickest, remote regions slowest. Couriers don't deliver on Sundays, and orders
// after 2 pm IST are dispatched the next day. (Demo orders themselves arrive in about 10 minutes.)

export const PINCODE_RE = /^[1-9]\d{5}$/

// Metro areas by the first three digits of the PIN code.
const METROS: Record<string, string> = {
  '110': 'Delhi', '400': 'Mumbai', '560': 'Bengaluru', '600': 'Chennai', '700': 'Kolkata',
  '500': 'Hyderabad', '411': 'Pune', '380': 'Ahmedabad',
}
// Remote areas: Jammu & Kashmir and Ladakh (18-19), the North East (78-79), Andaman & Nicobar (744).
const REMOTE = (pin: string) => /^(18|19|78|79|744)/.test(pin)

export type Zone = 'metro' | 'standard' | 'remote'

export interface Estimate {
  zone: Zone
  /** Metro name, when the PIN code is in one. */
  city?: string
  /** Working days after dispatch. */
  days: number
  /** Expected delivery day (date only, IST). */
  by: Date
}

const IST_MS = 5.5 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** The IST calendar day of a moment, as a UTC-midnight Date (so getUTCDay gives the IST weekday). */
const istDay = (t: Date) => {
  const d = new Date(t.getTime() + IST_MS)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

export function estimateDelivery(pin: string, now: Date = new Date()): Estimate | null {
  const p = pin.trim()
  if (!PINCODE_RE.test(p)) return null
  const city = METROS[p.slice(0, 3)]
  const zone: Zone = city ? 'metro' : REMOTE(p) ? 'remote' : 'standard'
  const days = zone === 'metro' ? 2 : zone === 'standard' ? 4 : 7
  // After 2 pm IST, dispatch is tomorrow.
  const istHour = new Date(now.getTime() + IST_MS).getUTCHours()
  let day = istDay(now)
  if (istHour >= 14) day = new Date(day.getTime() + DAY_MS)
  for (let left = days; left > 0; ) {
    day = new Date(day.getTime() + DAY_MS)
    if (day.getUTCDay() !== 0) left-- // Sundays don't count
  }
  return { zone, ...(city ? { city } : {}), days, by: day }
}

/** "Fri, 12 Dec" for an estimate date. */
export const deliveryDay = (by: Date) => by.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
