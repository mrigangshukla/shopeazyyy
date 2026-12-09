import { describe, expect, it } from 'vitest'
import { addressSchema, cartTotals, discountPercent, filtersToParams, parseFilters } from './shop.ts'

describe('listing filters', () => {
  it('parses and round-trips URL filters', () => {
    const f = parseFilters(new URLSearchParams('category=mens&color=Black,Navy&size=M&min=500&max=2000&rating=4&instock=1&sort=price_asc&page=2'))
    expect(f).toMatchObject({ category: 'mens', colors: ['Black', 'Navy'], sizes: ['M'], min: 500, max: 2000, rating: 4, inStock: true, sort: 'price_asc', page: 2 })
    expect(parseFilters(filtersToParams(f))).toEqual(f)
  })

  it('ignores junk', () => {
    const f = parseFilters(new URLSearchParams('sort=drop_table&rating=9&page=-3&min=abc'))
    expect(f.sort).toBe('popular')
    expect(f.rating).toBeUndefined()
    expect(f.page).toBe(1)
    expect(f.min).toBeUndefined()
  })

  it('leaves defaults out of the URL', () => {
    expect(filtersToParams(parseFilters(new URLSearchParams(''))).toString()).toBe('')
  })
})

describe('money', () => {
  it('computes discount percent', () => {
    expect(discountPercent(750, 1000)).toBe(25)
    expect(discountPercent(1000, 1000)).toBe(0)
  })

  it('adds delivery under ₹500 and reports savings', () => {
    expect(cartTotals([{ unitPrice: 299, qty: 1, mrp: 399 }])).toEqual({ subtotal: 299, savings: 100, deliveryFee: 49, total: 348, items: 1 })
    expect(cartTotals([{ unitPrice: 300, qty: 2 }]).deliveryFee).toBe(0)
    expect(cartTotals([]).total).toBe(0)
  })
})

describe('address validation', () => {
  it('normalises phone numbers and checks PIN codes', () => {
    const ok = addressSchema.parse({ fullName: 'Priya Sharma', phone: '+91 98765-43210', line1: '12, Hill Road', city: 'Mumbai', state: 'Maharashtra', pincode: '400050' })
    expect(ok.phone).toBe('9876543210')
    expect(ok.line2).toBeNull()
    expect(addressSchema.safeParse({ ...ok, pincode: '012345' }).success).toBe(false)
    expect(addressSchema.safeParse({ ...ok, state: 'Narnia' }).success).toBe(false)
  })
})
