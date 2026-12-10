import { describe, expect, it } from 'vitest'
import { advanceTimes, maskEmail } from './admin.ts'
import { fastTimeline, orderStatus } from './orders.ts'

describe('maskEmail', () => {
  it('keeps the first two letters and the domain', () => {
    expect(maskEmail('priya.sharma@gmail.com')).toBe('pr***@gmail.com')
    expect(maskEmail('a@x.in')).toBe('a***@x.in')
    expect(maskEmail('not-an-email')).toBe('***')
  })
})

describe('advanceTimes', () => {
  const placed = new Date('2026-12-01T10:00:00Z')
  const order = { ...fastTimeline(placed), cancelled_at: null }
  const at = (m: number) => new Date(placed.getTime() + m * 60_000)
  it('moves each step forward to now', () => {
    let o = { ...order }
    const now = at(0.5)
    for (const expected of ['shipped', 'out_for_delivery', 'delivered'] as const) {
      o = { ...o, ...advanceTimes(o, now)! }
      expect(orderStatus(o, now)).toBe(expected)
    }
    expect(advanceTimes(o, now)).toBeNull()
    expect(o.shipped_at <= o.out_for_delivery_at && o.out_for_delivery_at <= o.delivered_at).toBe(true)
  })
  it('leaves cancelled orders alone', () => {
    expect(advanceTimes({ ...order, cancelled_at: at(1) }, at(1.5))).toBeNull()
  })
})
