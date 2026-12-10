// Ranks products for Sylvie's suggestions and explains each pick. Pure, so it's easy to test.

export interface Candidate {
  id: string; name: string; brand: string; type: string; categoryId: string
  price: number; mrp: number; rating: number; reviewCount: number; salesCount: number
  inStock: boolean; colors: string[]
  /** Median price of listed products of the same type ("similar hoodies"). */
  peerMedian: number
}

/** What we know the customer likes (from their persona and past orders). */
export interface Taste { brands: string[]; colors: string[]; categories: string[]; /** usual spend per item, rupees */ budget?: number }

export interface Scored { score: number; why: string[] }

const PRIOR_REVIEWS = 5
const PRIOR_RATING = 3.8

/** Rating pulled towards the store average when there are few reviews (same as the shop's "Top rated"). */
export const weightedRating = (rating: number, n: number) => (n * rating + PRIOR_REVIEWS * PRIOR_RATING) / (n + PRIOR_REVIEWS)

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`
const lower = (xs: string[]) => xs.map((x) => x.toLowerCase())

/**
 * Score in roughly 0..1: rating quality 45%, price vs similar products 20%, discount 15%,
 * popularity 20% (log-scaled against the most popular candidate), plus small bonuses for brands,
 * colours and categories the customer already likes. Out-of-stock products sink to the bottom.
 */
export function score(c: Candidate, maxSales: number, taste?: Taste): Scored {
  const why: string[] = []
  const wr = weightedRating(c.rating, c.reviewCount)
  const quality = clamp((wr - 3) / 2, 0, 1)
  const value = c.peerMedian > 0 ? clamp((c.peerMedian - c.price) / c.peerMedian, -0.5, 0.5) + 0.5 : 0.5
  const discount = c.mrp > c.price ? (c.mrp - c.price) / c.mrp : 0
  const popularity = maxSales > 0 ? Math.log1p(c.salesCount) / Math.log1p(maxSales) : 0
  let s = 0.45 * quality + 0.2 * value + 0.15 * discount + 0.2 * popularity

  if (c.reviewCount > 0) why.push(`${c.rating.toFixed(1)}★ from ${c.reviewCount} review${c.reviewCount === 1 ? '' : 's'}`)
  if (c.peerMedian > 0 && c.price <= c.peerMedian * 0.85) why.push(`${rupees(c.peerMedian - c.price)} below the typical ${c.type.toLowerCase()} price`)
  if (discount >= 0.2) why.push(`${Math.round(discount * 100)}% off`)
  if (popularity >= 0.8 && c.salesCount >= 50) why.push(`popular: ${c.salesCount.toLocaleString('en-IN')} sold`)

  if (taste) {
    if (lower(taste.brands).includes(c.brand.toLowerCase())) { s += 0.05; why.push(`a brand you've bought before (${c.brand})`) }
    const liked = c.colors.find((col) => lower(taste.colors).includes(col.toLowerCase()))
    if (liked) { s += 0.03; why.push(`comes in ${liked}, a colour you like`) }
    if (lower(taste.categories).includes(c.categoryId.toLowerCase())) s += 0.02
    if (taste.budget && c.price <= taste.budget * 1.3 && c.price >= taste.budget * 0.5) { s += 0.02; why.push('close to what you usually spend') }
  }
  if (!c.inStock) { s -= 1; why.push('sold out right now') }
  return { score: Math.round(s * 1000) / 1000, why }
}

/** How well a product matches the customer: brand 2, colour 1, category 1, near their usual budget 1. */
export function affinity(c: Candidate, taste: Taste): number {
  let a = 0
  if (lower(taste.brands).includes(c.brand.toLowerCase())) a += 2
  if (c.colors.some((col) => lower(taste.colors).includes(col.toLowerCase()))) a += 1
  if (lower(taste.categories).includes(c.categoryId.toLowerCase())) a += 1
  if (taste.budget && c.price <= taste.budget * 1.3 && c.price >= taste.budget * 0.5) a += 1
  return a
}

export type Badge = 'best_pick' | 'for_you'

/**
 * Badges for a ranked list: "best_pick" is the top in-stock product overall; "for_you" is the
 * in-stock product that best matches the customer's taste (needs at least two matching signals),
 * preferring a different product from the best pick so the customer sees two options.
 */
export function badges<T extends Candidate & Scored>(ranked: T[], taste?: Taste): Map<string, Badge[]> {
  const out = new Map<string, Badge[]>()
  const add = (id: string, b: Badge) => out.set(id, [...(out.get(id) ?? []), b])
  const inStock = ranked.filter((c) => c.inStock)
  if (!inStock.length) return out
  add(inStock[0].id, 'best_pick')
  if (taste) {
    const fits = inStock.map((c) => ({ c, a: affinity(c, taste) })).filter((x) => x.a >= 2)
      .sort((x, y) => y.a - x.a || y.c.score - x.c.score)
    const pick = fits.find((x) => x.c.id !== inStock[0].id) ?? fits[0]
    if (pick) add(pick.c.id, 'for_you')
  }
  return out
}

/** Best first. Ties keep a stable order by id. */
export function rank<T extends Candidate>(cands: T[], taste?: Taste): (T & Scored)[] {
  const maxSales = Math.max(0, ...cands.map((c) => c.salesCount))
  return cands
    .map((c) => ({ ...c, ...score(c, maxSales, taste) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}
