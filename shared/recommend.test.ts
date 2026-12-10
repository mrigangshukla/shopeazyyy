import { describe, expect, it } from 'vitest'
import { affinity, badges, rank, score, weightedRating, type Candidate } from './recommend.ts'

const base: Candidate = {
  id: 'P1', name: 'Hoodie', brand: 'Urbano', type: 'Hoodie', categoryId: 'mens', price: 1000, mrp: 1000,
  rating: 4.2, reviewCount: 40, salesCount: 100, inStock: true, colors: ['Black'], peerMedian: 1000,
}

describe('weightedRating', () => {
  it('pulls few-review ratings towards the average', () => {
    expect(weightedRating(5, 1)).toBeLessThan(weightedRating(4.6, 200))
  })
})

describe('rank', () => {
  it('prefers many good reviews over one perfect one', () => {
    const [first] = rank([{ ...base, id: 'A', rating: 5, reviewCount: 1 }, { ...base, id: 'B', rating: 4.6, reviewCount: 200 }])
    expect(first.id).toBe('B')
  })
  it('prefers the cheaper of two otherwise equal products and says why', () => {
    const [first] = rank([{ ...base, id: 'A' }, { ...base, id: 'B', price: 700 }])
    expect(first.id).toBe('B')
    expect(first.why).toContain('₹300 below the typical hoodie price')
  })
  it('puts sold-out products last', () => {
    const r = rank([{ ...base, id: 'A', inStock: false, rating: 5, reviewCount: 500 }, { ...base, id: 'B' }])
    expect(r.map((c) => c.id)).toEqual(['B', 'A'])
    expect(r[1].why).toContain('sold out right now')
  })
  it('gives a small boost for a brand and colour the customer likes', () => {
    const taste = { brands: ['urbano'], colors: ['black'], categories: [] }
    const plain = score({ ...base, brand: 'Other', colors: ['Red'] }, 100, taste)
    const liked = score(base, 100, taste)
    expect(liked.score).toBeGreaterThan(plain.score)
    expect(liked.why).toContain("a brand you've bought before (Urbano)")
    expect(liked.why).toContain('comes in Black, a colour you like')
  })
  it('mentions big discounts', () => {
    expect(score({ ...base, mrp: 2000 }, 100).why).toContain('50% off')
  })
})

describe('badges', () => {
  const taste = { brands: ['Zest'], colors: ['Blue'], categories: ['mens'], budget: 900 }
  const items = rank([
    { ...base, id: 'TOP', rating: 4.8, reviewCount: 300, brand: 'Other', colors: ['Red'], categoryId: 'home' },
    { ...base, id: 'MINE', rating: 4.0, reviewCount: 30, brand: 'Zest', colors: ['Blue'], price: 950 },
    { ...base, id: 'MEH', rating: 3.9, reviewCount: 10, brand: 'Other', colors: ['Red'] },
  ])
  it('marks the best overall and a different product that fits the customer', () => {
    const b = badges(items, taste)
    expect(b.get('TOP')).toEqual(['best_pick'])
    expect(b.get('MINE')).toEqual(['for_you'])
    expect(b.has('MEH')).toBe(false)
  })
  it('gives no "for you" without a profile or without a real match', () => {
    expect([...badges(items).values()]).toEqual([['best_pick']])
    expect([...badges(items, { brands: [], colors: [], categories: ['mens'] }).values()]).toEqual([['best_pick']])
  })
  it('can give both badges to one product when it is also the best fit', () => {
    expect(badges([items[1]], taste).get('MINE')).toEqual(['best_pick', 'for_you'])
  })
  it('scores budget fit as part of affinity', () => {
    expect(affinity({ ...base, price: 900 }, { brands: [], colors: [], categories: [], budget: 900 })).toBe(1)
    expect(affinity({ ...base, price: 5000 }, { brands: [], colors: [], categories: [], budget: 900 })).toBe(0)
  })
})
