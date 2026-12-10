import { describe, expect, it } from 'vitest'
import { fastTimeline } from './orders.ts'
import { canCancel, canExchange, canReturn, refundRoute, returnDeadline } from './policy.ts'

const placed = new Date('2026-12-01T10:00:00Z')
const order = { ...fastTimeline(placed), cancelled_at: null }
const at = (minutes: number) => new Date(placed.getTime() + minutes * 60_000)
const item = { status: 'active', returnable: true }

describe('canCancel', () => {
  it('allows cancelling before the order ships', () => {
    expect(canCancel(order, item, at(1))).toEqual({ ok: true })
  })
  it('refuses once shipped', () => {
    expect(canCancel(order, item, at(2)).ok).toBe(false)
    expect(canCancel(order, item, at(30)).ok).toBe(false)
  })
  it('refuses items already cancelled or being returned', () => {
    expect(canCancel(order, { ...item, status: 'cancelled' }, at(1)).ok).toBe(false)
    expect(canCancel({ ...order, cancelled_at: at(0.5) }, item, at(1)).ok).toBe(false)
    expect(canCancel(order, { ...item, status: 'return_requested' }, at(1)).ok).toBe(false)
  })
})

describe('canReturn', () => {
  it('allows returns from delivery until 7 days after', () => {
    expect(canReturn(order, item, at(10))).toEqual({ ok: true })
    expect(canReturn(order, item, new Date(returnDeadline(order).getTime() - 1000))).toEqual({ ok: true })
  })
  it('refuses before delivery and after the window', () => {
    expect(canReturn(order, item, at(9)).ok).toBe(false)
    expect(canReturn(order, item, new Date(returnDeadline(order).getTime() + 1000)).ok).toBe(false)
  })
  it('refuses Books and Beauty', () => {
    const r = canReturn(order, { ...item, returnable: false }, at(20))
    expect(r).toEqual({ ok: false, reason: 'Books and Beauty items cannot be returned.' })
  })
  it('refuses items already returned, returning or cancelled', () => {
    for (const status of ['returned', 'return_requested', 'cancelled']) expect(canReturn(order, { ...item, status }, at(20)).ok).toBe(false)
  })
})

describe('refundRoute', () => {
  it('sends prepaid refunds to the original method', () => {
    expect(refundRoute('upi', false)).toBe('original')
    expect(refundRoute('card', true)).toBe('original')
  })
  it('refunds nothing for undelivered COD and uses the wallet after delivery', () => {
    expect(refundRoute('cod', false)).toBe('none')
    expect(refundRoute('cod', true)).toBe('wallet')
  })
})

describe('canExchange', () => {
  it('follows the return window', () => {
    expect(canExchange(order, item, at(30))).toEqual({ ok: true })
    expect(canExchange(order, item, at(5)).ok).toBe(false)
    expect(canExchange(order, item, at(10 + 8 * 24 * 60)).ok).toBe(false)
  })
  it('refuses Books and Beauty, and items already exchanged or returned', () => {
    const r = canExchange(order, { ...item, returnable: false }, at(30))
    expect(r.ok === false && r.reason).toBe('Books and Beauty items cannot be exchanged.')
    expect(canExchange(order, { ...item, status: 'exchanged' }, at(30)).ok).toBe(false)
    expect(canExchange(order, { ...item, status: 'exchange_requested' }, at(30)).ok).toBe(false)
    expect(canExchange(order, { ...item, status: 'returned' }, at(30)).ok).toBe(false)
  })
})
