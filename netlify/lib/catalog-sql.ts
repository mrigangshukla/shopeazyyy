// SQL building blocks for product cards, shared by the catalogue and cart functions.
import type { Filters, ProductCard } from '../../shared/shop.ts'

/** Aggregates every product needs for a card: rating, review count, stock, colours. */
export const CARD_CTES = `
  r AS (SELECT product_id, avg(rating)::float AS avg, count(*)::int AS n FROM reviews GROUP BY product_id),
  v AS (SELECT product_id, sum(stock)::int AS stock,
          coalesce(array_agg(DISTINCT color) FILTER (WHERE color IS NOT NULL), '{}') AS colors
        FROM variants WHERE NOT retired GROUP BY product_id)`

export const CARD_COLUMNS = `
  p.id, p.slug, p.name, p.brand, p.type, p.category_id, p.price, p.mrp, p.image, p.created_at,
  coalesce(r.avg, 0) AS rating, coalesce(r.n, 0) AS review_count, coalesce(v.stock, 0) > 0 AS in_stock,
  coalesce(v.colors, '{}') AS colors, s.name AS seller_name`

export const CARD_JOINS = `
  FROM products p
  JOIN sellers s ON s.id = p.seller_id
  LEFT JOIN r ON r.product_id = p.id
  LEFT JOIN v ON v.product_id = p.id`

/** Review-count-weighted rating, so one 5-star review doesn't outrank two hundred 4.6s. */
export const WEIGHTED_RATING = `((coalesce(r.n, 0) * coalesce(r.avg, 0) + 5 * 3.8) / (coalesce(r.n, 0) + 5))`

export const ORDER_BY: Record<Filters['sort'], string> = {
  popular: 'p.sales_count DESC, p.id',
  rating: `${WEIGHTED_RATING} DESC, p.id`,
  new: 'p.created_at DESC, p.id',
  price_asc: 'p.price ASC, p.id',
  price_desc: 'p.price DESC, p.id',
  discount: '((p.mrp - p.price)::float / p.mrp) DESC, p.id',
}

export interface CardRow {
  id: string; slug: string; name: string; brand: string; type: string; category_id: string; price: number; mrp: number
  image: string; created_at: string | Date; rating: number; review_count: number; in_stock: boolean; colors: string[]; seller_name: string
}

export function toCard(r: CardRow): ProductCard {
  return {
    id: r.id, slug: r.slug, name: r.name, brand: r.brand, type: r.type, categoryId: r.category_id, price: r.price, mrp: r.mrp,
    image: r.image, rating: Math.round(Number(r.rating) * 10) / 10, reviewCount: r.review_count, inStock: r.in_stock,
    colors: r.colors, sellerName: r.seller_name, createdAt: new Date(r.created_at).toISOString(),
  }
}

/** WHERE clause + params for a listing. Parameters are numbered from `start`. */
export function listingWhere(f: Filters, start = 1): { where: string; params: unknown[] } {
  const conds = ['p.listed']
  const params: unknown[] = []
  const add = (sql: (n: string) => string, value: unknown) => {
    params.push(value)
    conds.push(sql(`$${start + params.length - 1}`))
  }
  if (f.category) add((n) => `p.category_id = ${n}`, f.category)
  if (f.q) add((n) => `(p.name ILIKE ${n} OR p.brand ILIKE ${n} OR p.type ILIKE ${n} OR array_to_string(p.tags, ' ') ILIKE ${n} OR s.name ILIKE ${n})`, `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
  if (f.min !== undefined) add((n) => `p.price >= ${n}`, f.min)
  if (f.max !== undefined) add((n) => `p.price <= ${n}`, f.max)
  if (f.colors.length) add((n) => `EXISTS (SELECT 1 FROM variants x WHERE x.product_id = p.id AND NOT x.retired AND x.color = ANY(${n}))`, f.colors)
  if (f.sizes.length) add((n) => `EXISTS (SELECT 1 FROM variants x WHERE x.product_id = p.id AND NOT x.retired AND coalesce(x.size, x.option) = ANY(${n}))`, f.sizes)
  if (f.rating) add((n) => `coalesce(r.avg, 0) >= ${n}`, f.rating)
  if (f.seller) add((n) => `s.slug = ${n}`, f.seller)
  if (f.inStock) conds.push('coalesce(v.stock, 0) > 0')
  return { where: conds.join(' AND '), params }
}

const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
/** Sizes in the order shoppers expect: S, M, L…, then numbers, then the rest. */
export function sortSizes(sizes: string[]): string[] {
  const key = (s: string) => {
    const i = SIZE_ORDER.indexOf(s)
    if (i >= 0) return [0, i, s] as const
    const n = parseFloat(s.replace(/[^\d.]/g, ''))
    return Number.isFinite(n) ? ([1, n, s] as const) : ([2, 0, s] as const)
  }
  return [...sizes].sort((a, b) => {
    const [ga, na, sa] = key(a)
    const [gb, nb, sb] = key(b)
    return ga - gb || na - nb || sa.localeCompare(sb)
  })
}
