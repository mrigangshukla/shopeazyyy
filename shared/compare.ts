// Side-by-side product comparison: the /compare page, the "Compare" tray, and Sylvie's
// compare_products tool all use these shapes.
import type { ProductCard } from './shop.ts'

export const MAX_COMPARE = 4

export interface CompareItem extends ProductCard {
  categoryName: string
  returnable: boolean
  /** "Runs small" etc. when reviews clearly say so. */
  fit: string | null
  /** "Customers say…" line and points, when the product has a summary. */
  says: { line: string; pros: string[]; cons: string[] } | null
}

/** Which product wins each row: lowest price, best rating (needs 3+ reviews), most reviewed. */
export function winners(items: Pick<CompareItem, 'id' | 'price' | 'rating' | 'reviewCount'>[]): { price?: string; rating?: string; reviews?: string } {
  if (items.length < 2) return {}
  const best = <T,>(xs: T[], better: (a: T, b: T) => boolean) => xs.reduce((a, b) => (better(b, a) ? b : a))
  const unique = <K extends keyof (typeof items)[number]>(key: K, value: (typeof items)[number][K]) => items.filter((i) => i[key] === value).length === 1
  const cheapest = best(items, (a, b) => a.price < b.price)
  const rated = items.filter((i) => i.reviewCount >= 3)
  const topRated = rated.length ? best(rated, (a, b) => a.rating > b.rating) : null
  const most = best(items, (a, b) => a.reviewCount > b.reviewCount)
  return {
    price: unique('price', cheapest.price) ? cheapest.id : undefined,
    rating: topRated && rated.filter((i) => i.rating === topRated.rating).length === 1 ? topRated.id : undefined,
    reviews: unique('reviewCount', most.reviewCount) && most.reviewCount > 0 ? most.id : undefined,
  }
}

/** The product ids in a /compare?ids=… link, de-duplicated and capped. */
export function parseCompareIds(raw: string | null): string[] {
  return [...new Set((raw ?? '').split(',').map((s) => s.trim()).filter((s) => /^[\w-]{1,120}$/.test(s)))].slice(0, MAX_COMPARE)
}
