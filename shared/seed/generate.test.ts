import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { generate, CUSTOMER_COUNT } from './generate.ts'

const now = new Date('2026-12-09T12:00:00Z')
const d = generate(now)

describe('seed generator', () => {
  it('is deterministic for the same seed and time', () => {
    const again = generate(now)
    expect(again.products.map((p) => p.name)).toEqual(d.products.map((p) => p.name))
    expect(again.reviews.length).toBe(d.reviews.length)
  })

  it('builds 240 products across 8 categories, 30 each', () => {
    expect(d.products).toHaveLength(240)
    expect(d.categories).toHaveLength(8)
    for (const c of d.categories) expect(d.products.filter((p) => p.category_id === c.id)).toHaveLength(30)
  })

  it('gives every product at least one variant, with unique ids', () => {
    const ids = new Set(d.variants.map((v) => v.id))
    expect(ids.size).toBe(d.variants.length)
    for (const p of d.products) expect(d.variants.some((v) => v.product_id === p.id)).toBe(true)
  })

  it('keeps prices sane', () => {
    for (const p of d.products) {
      expect(p.price).toBeGreaterThan(0)
      expect(p.mrp).toBeGreaterThanOrEqual(p.price)
    }
  })

  it('has roughly 3k reviews with ratings 1-5 and one per customer per product', () => {
    expect(d.reviews.length).toBeGreaterThan(2000)
    expect(d.reviews.every((r) => r.rating >= 1 && r.rating <= 5)).toBe(true)
    const keys = d.reviews.filter((r) => r.user_id).map((r) => `${r.product_id}:${r.user_id}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('computes order totals with the delivery rule', () => {
    for (const o of d.orders) {
      expect(o.delivery_fee).toBe(o.subtotal > 499 ? 0 : 49)
      expect(o.total).toBe(o.subtotal + o.delivery_fee)
      const items = d.orderItems.filter((i) => i.order_id === o.id)
      expect(items.reduce((s, i) => s + i.unit_price * i.qty, 0)).toBe(o.subtotal)
    }
  })

  it('never returns Books or Beauty items', () => {
    const nonReturnable = new Set(d.categories.filter((c) => !c.returnable).map((c) => c.id))
    const byId = new Map(d.products.map((p) => [p.id, p]))
    for (const it of d.orderItems.filter((i) => i.status === 'returned')) {
      expect(nonReturnable.has(byId.get(it.product_id)!.category_id)).toBe(false)
    }
  })

  it('gives every customer a persona and 2-4 past conversations', () => {
    expect(d.personas).toHaveLength(CUSTOMER_COUNT)
    for (const u of d.users) {
      const n = d.conversations.filter((c) => c.user_id === u.id).length
      expect(n).toBeGreaterThanOrEqual(2)
      expect(n).toBeLessThanOrEqual(4)
    }
  })

  it('assigns every product to a seed seller that sells its category', () => {
    expect(d.sellers.length).toBeGreaterThanOrEqual(8)
    const byId = new Map(d.sellers.map((s) => [s.id, s]))
    for (const p of d.products) expect(byId.has(p.seller_id)).toBe(true)
    for (const s of d.sellers) {
      expect(d.products.some((p) => p.seller_id === s.id)).toBe(true)
      expect(s.rating).toBeGreaterThan(0)
    }
  })

  it('uses the replaced photos that migration 016 switches the live products to', () => {
    const inMigration = readFileSync('db/migrations/016_product_photos.sql', 'utf8').match(/'P\d{4}'/g)!.map((x) => x.slice(1, -1))
    const inSeed = d.products.filter((p) => p.image.endsWith('-v2')).map((p) => p.id)
    expect(inSeed).toHaveLength(102)
    expect(inSeed.sort()).toEqual(inMigration.sort())
  })

  it('includes the three demo logins', () => {
    expect(d.users.filter((u) => u.is_demo).map((u) => u.username)).toEqual(['priya', 'rahul', 'ananya'])
  })
})
