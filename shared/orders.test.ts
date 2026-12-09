import { describe, expect, it } from 'vitest'
import { deliveryFee, fastTimeline, orderStatus } from './orders.ts'

describe('orderStatus', () => {
  const placed = new Date('2026-12-09T10:00:00Z')
  const t = { ...fastTimeline(placed), cancelled_at: null }
  const at = (min: number) => new Date(placed.getTime() + min * 60_000)

  it('advances along the fast demo timeline', () => {
    expect(orderStatus(t, at(1))).toBe('placed')
    expect(orderStatus(t, at(2))).toBe('shipped')
    expect(orderStatus(t, at(6))).toBe('out_for_delivery')
    expect(orderStatus(t, at(10))).toBe('delivered')
  })

  it('reports cancelled orders as cancelled', () => {
    expect(orderStatus({ ...t, cancelled_at: at(1) }, at(20))).toBe('cancelled')
  })
})

describe('deliveryFee', () => {
  it('is free over ₹499 and ₹49 otherwise', () => {
    expect(deliveryFee(500)).toBe(0)
    expect(deliveryFee(499)).toBe(49)
  })
})
