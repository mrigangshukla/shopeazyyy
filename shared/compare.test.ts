import { describe, expect, it } from 'vitest'
import { parseCompareIds, winners } from './compare.ts'

describe('winners', () => {
  const a = { id: 'A', price: 999, rating: 4.2, reviewCount: 30 }
  const b = { id: 'B', price: 1299, rating: 4.6, reviewCount: 12 }
  it('marks the cheapest, best rated and most reviewed', () => {
    expect(winners([a, b])).toEqual({ price: 'A', rating: 'B', reviews: 'A' })
  })
  it('marks nothing on a tie, ignores ratings from under 3 reviews, and needs two products', () => {
    expect(winners([a, { ...b, price: 999, reviewCount: 30, rating: 4.2 }])).toEqual({ price: undefined, rating: undefined, reviews: undefined })
    expect(winners([a, { ...b, rating: 5, reviewCount: 2 }]).rating).toBe('A')
    expect(winners([a])).toEqual({})
  })
})

describe('parseCompareIds', () => {
  it('keeps up to 4 distinct, safe ids', () => {
    expect(parseCompareIds('P1, P2,P1,,bad id!,P3,P4,P5')).toEqual(['P1', 'P2', 'P3', 'P4'])
    expect(parseCompareIds(null)).toEqual([])
  })
})
