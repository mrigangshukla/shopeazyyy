import { describe, expect, it } from 'vitest'
import { wishNote } from './wishlist.ts'

describe('wishNote', () => {
  it('says what changed since the product was saved', () => {
    expect(wishNote({ price: 1599, priceAtAdd: 1999, inStock: true })).toBe('₹400 cheaper than when you saved it')
    expect(wishNote({ price: 1999, priceAtAdd: 1999, inStock: true })).toBeNull()
    expect(wishNote({ price: 2199, priceAtAdd: 1999, inStock: true })).toBeNull()
    expect(wishNote({ price: 1599, priceAtAdd: 1999, inStock: false })).toMatch(/Sold out/)
  })
})
