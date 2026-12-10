import { describe, expect, it } from 'vitest'
import { deliveryDay, estimateDelivery } from './delivery.ts'

// Thursday 10 Dec 2026, 11:00 IST (05:30 UTC) and 16:00 IST (10:30 UTC).
const thuMorning = new Date('2026-12-10T05:30:00Z')
const thuAfternoon = new Date('2026-12-10T10:30:00Z')

describe('estimateDelivery', () => {
  it('rejects anything but a 6-digit PIN code not starting with 0', () => {
    expect(estimateDelivery('12345')).toBeNull()
    expect(estimateDelivery('012345')).toBeNull()
    expect(estimateDelivery('40005a')).toBeNull()
  })
  it('is quickest for metros', () => {
    const e = estimateDelivery('400050', thuMorning)!
    expect(e).toMatchObject({ zone: 'metro', city: 'Mumbai', days: 2 })
    expect(deliveryDay(e.by)).toBe('Sat, 12 Dec')
  })
  it('skips Sundays and dispatches next day after 2 pm', () => {
    // standard: 4 working days from Thu → Fri, Sat, (Sun skipped) Mon, Tue 15 Dec
    expect(deliveryDay(estimateDelivery('302001', thuMorning)!.by)).toBe('Tue, 15 Dec')
    // after 2 pm dispatch is Fri → Sat, Mon, Tue, Wed 16 Dec
    expect(deliveryDay(estimateDelivery('302001', thuAfternoon)!.by)).toBe('Wed, 16 Dec')
  })
  it('takes longest for remote areas', () => {
    expect(estimateDelivery('190001', thuMorning)).toMatchObject({ zone: 'remote', days: 7 })
    expect(estimateDelivery('744101', thuMorning)?.zone).toBe('remote')
    expect(estimateDelivery('781001', thuMorning)?.zone).toBe('remote')
  })
})
