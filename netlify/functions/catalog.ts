// /api/catalog/*: home page sections, product listing with filters, product detail, more reviews, shop pages.
import type { Config } from '@netlify/functions'
import { PAGE_SIZE, parseFilters, type Facets, type ProductDetail, type ProductList, type Review } from '../../shared/shop.ts'
import { CARD_COLUMNS, CARD_CTES, CARD_JOINS, listingWhere, ORDER_BY, sortSizes, toCard, type CardRow } from '../lib/catalog-sql.ts'
import { db } from '../lib/db.ts'
import { currentUser, type UserRow } from '../lib/session.ts'
import { sizeAdviceFor } from '../lib/size-advice.ts'
import { loadCompare } from '../lib/compare.ts'
import { parseCompareIds } from '../../shared/compare.ts'
import type { ReviewSummary } from '../../shared/review-summary.ts'
import { handle, HttpError, json } from '../lib/http.ts'
import { nextMidnightIST } from '../../shared/time.ts'

export const config: Config = { path: '/api/catalog/*' }

// Catalogue reads can be cached briefly by the browser; stock shown on product pages is re-checked at checkout.
const CACHE = { 'cache-control': 'public, max-age=30' }

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
    const url = new URL(req.url)
    const [, section, slug, sub] = url.pathname.replace(/^\/api\/catalog/, '').split('/')
    if (section === 'home') return json(await home(), 200, CACHE)
    if (section === 'products' && !slug) return json(await listing(url.searchParams), 200, CACHE)
    if (section === 'products' && slug && sub === 'reviews') return json(await moreReviews(slug, url.searchParams), 200, CACHE)
    if (section === 'products' && slug) return json(await detail(slug, await currentUser(req)), 200, { 'cache-control': 'no-store' })
    if (section === 'sellers' && slug) return json(await shop(slug), 200, CACHE)
    if (section === 'compare') return json({ items: await loadCompare(db(), parseCompareIds(url.searchParams.get('ids'))) }, 200, CACHE)
    throw new HttpError(404, 'Not found')
  })

async function listing(search: URLSearchParams): Promise<ProductList> {
  const f = parseFilters(search)
  const sql = db()
  const { where, params } = listingWhere(f)
  const offset = (f.page - 1) * PAGE_SIZE
  // Facets describe the category (and search) the shopper is in, not the narrowed result,
  // so picking one colour doesn't hide the others.
  const base = listingWhere({ ...f, colors: [], sizes: [], min: undefined, max: undefined, rating: undefined, seller: undefined, inStock: false })
  const [rows, facetRows] = await sql.transaction([
    sql.query(
      `WITH ${CARD_CTES} SELECT ${CARD_COLUMNS}, count(*) OVER()::int AS total ${CARD_JOINS} WHERE ${where} ORDER BY ${ORDER_BY[f.sort]} LIMIT ${PAGE_SIZE} OFFSET ${offset}`,
      params,
    ),
    sql.query(
      `WITH ${CARD_CTES}, m AS (SELECT p.id, p.price, s.slug AS seller_slug, s.name AS seller_name ${CARD_JOINS} WHERE ${base.where})
       SELECT
         (SELECT coalesce(array_agg(DISTINCT x.color), '{}') FROM variants x JOIN m ON m.id = x.product_id WHERE NOT x.retired AND x.color IS NOT NULL) AS colors,
         (SELECT coalesce(array_agg(DISTINCT coalesce(x.size, x.option)), '{}') FROM variants x JOIN m ON m.id = x.product_id WHERE NOT x.retired AND coalesce(x.size, x.option) IS NOT NULL) AS sizes,
         (SELECT coalesce(json_agg(DISTINCT jsonb_build_object('id', seller_slug, 'name', seller_name)), '[]') FROM m) AS sellers,
         (SELECT coalesce(min(price), 0) FROM m) AS min_price, (SELECT coalesce(max(price), 0) FROM m) AS max_price`,
      base.params,
    ),
  ]) as [(CardRow & { total: number })[], { colors: string[]; sizes: string[]; sellers: { id: string; name: string }[]; min_price: number; max_price: number }[]]
  const total = rows[0]?.total ?? 0
  const fr = facetRows[0]
  const facets: Facets = {
    colors: [...fr.colors].sort(),
    sizes: sortSizes(fr.sizes),
    sellers: [...fr.sellers].sort((a, b) => a.name.localeCompare(b.name)),
    price: { min: fr.min_price, max: fr.max_price },
  }
  return { items: rows.map(toCard), total, page: f.page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), facets }
}

async function home() {
  const sql = db()
  const [cats, deals, arrivals, best, testimonials, shops] = (await sql.transaction([
    sql.query(`SELECT c.id, c.name, c.returnable, count(p.id)::int AS count,
        (SELECT p2.image FROM products p2 WHERE p2.category_id = c.id AND p2.listed ORDER BY p2.sales_count DESC LIMIT 1) AS image
      FROM categories c LEFT JOIN products p ON p.category_id = c.id AND p.listed
      GROUP BY c.id ORDER BY c.sort_order`),
    // Deals of the day: 8 well-discounted in-stock products, reshuffled every day (IST).
    sql.query(`WITH ${CARD_CTES} SELECT ${CARD_COLUMNS} ${CARD_JOINS}
      WHERE p.listed AND coalesce(v.stock, 0) > 0 AND p.mrp > 0 AND (p.mrp - p.price)::float / p.mrp >= 0.2
      ORDER BY md5(to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') || p.id) LIMIT 8`),
    sql.query(`WITH ${CARD_CTES}, ranked AS (SELECT ${CARD_COLUMNS}, row_number() OVER (PARTITION BY p.category_id ORDER BY p.created_at DESC) AS rn ${CARD_JOINS} WHERE p.listed)
      SELECT * FROM ranked WHERE rn <= 8`),
    sql.query(`WITH ${CARD_CTES} SELECT ${CARD_COLUMNS} ${CARD_JOINS} WHERE p.listed ORDER BY p.sales_count DESC LIMIT 8`),
    sql.query(`SELECT rv.author_name, rv.title, rv.body, rv.rating, p.name AS product, p.slug, p.image
      FROM reviews rv JOIN products p ON p.id = rv.product_id
      WHERE rv.rating = 5 AND rv.verified AND length(rv.body) > 55 AND p.listed
      ORDER BY md5(to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') || rv.id) LIMIT 6`),
    // The store's own nine shops; visitors' shops aren't advertised on the home page.
    sql`SELECT slug, name FROM sellers WHERE is_seed ORDER BY name`,
  ])) as [Record<string, unknown>[], CardRow[], (CardRow & { rn: number })[], CardRow[], Record<string, unknown>[], { slug: string; name: string }[]]

  const newArrivals: Record<string, ReturnType<typeof toCard>[]> = {}
  for (const r of arrivals) (newArrivals[r.category_id] ??= []).push(toCard(r))
  return {
    categories: cats.map((c) => ({ id: c.id, name: c.name, count: c.count, image: c.image })),
    deals: deals.map(toCard),
    dealsEndAt: nextMidnightIST().toISOString(),
    newArrivals,
    bestsellers: best.map(toCard),
    shops,
    testimonials: testimonials.map((t) => ({ author: t.author_name, title: t.title, body: t.body, rating: t.rating, product: t.product, slug: t.slug, image: t.image })),
  }
}


interface ReviewRow { id: string; author_name: string; rating: number; title: string; body: string; fit: string | null; verified: boolean; created_at: string | Date; images: string[] }
const toReview = (r: ReviewRow): Review => ({
  id: r.id, author: r.author_name, rating: r.rating, title: r.title, body: r.body, fit: r.fit, verified: r.verified,
  createdAt: new Date(r.created_at).toISOString(), images: r.images ?? [],
})

const REVIEW_SORT = { new: 'created_at DESC, id', high: 'rating DESC, created_at DESC, id', low: 'rating ASC, created_at DESC, id' } as const

async function detail(slug: string, user: UserRow | null): Promise<ProductDetail> {
  const sql = db()
  const [, rows, variants, breakdown, reviews, summary, similar] = (await sql.transaction([
    sql`SELECT release_expired_holds()`,
    sql.query(`WITH ${CARD_CTES} SELECT ${CARD_COLUMNS}, p.description, p.option_label, p.tags, p.images, c.name AS category_name, c.returnable,
        s.id AS seller_id, s.slug AS seller_slug, s.city AS seller_city, s.rating AS seller_rating, s.is_seed AS seller_is_seed
      ${CARD_JOINS} JOIN categories c ON c.id = p.category_id WHERE p.slug = $1 AND p.listed`, [slug]),
    sql`SELECT v.id, v.color, v.size, v.option, p.price + v.price_delta AS price, v.stock FROM variants v JOIN products p ON p.id = v.product_id WHERE p.slug = ${slug} AND NOT v.retired ORDER BY v.id`,
    sql`SELECT rv.rating, rv.fit, count(*)::int AS n FROM reviews rv JOIN products p ON p.id = rv.product_id WHERE p.slug = ${slug} GROUP BY rv.rating, rv.fit`,
    sql.query(`SELECT * FROM (SELECT rv.* FROM reviews rv JOIN products p ON p.id = rv.product_id WHERE p.slug = $1) t ORDER BY ${REVIEW_SORT.new} LIMIT 8`, [slug]),
    sql`SELECT s.summary, s.review_count FROM review_summaries s JOIN products p ON p.id = s.product_id WHERE p.slug = ${slug}`,
    sql.query(`WITH ${CARD_CTES}, me AS (SELECT id AS me_id, category_id AS me_category, type AS me_type FROM products WHERE slug = $1)
      SELECT ${CARD_COLUMNS} ${CARD_JOINS} JOIN me ON me.me_category = p.category_id
      WHERE p.listed AND p.id <> me.me_id AND coalesce(v.stock, 0) > 0
      ORDER BY (p.type = me.me_type) DESC, p.sales_count DESC, p.id LIMIT 4`, [slug]),
  ])) as [unknown, Record<string, unknown>[], ProductDetail['variants'], { rating: number; fit: string | null; n: number }[], ReviewRow[], { summary: ReviewSummary; review_count: number }[], CardRow[]]

  const p = rows[0]
  if (!p) throw new HttpError(404, 'This product is not listed any more.')
  const ratingBreakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as ProductDetail['ratingBreakdown']
  const fit = { runs_small: 0, true_to_size: 0, runs_large: 0 }
  for (const b of breakdown) {
    ratingBreakdown[b.rating as 1 | 2 | 3 | 4 | 5] += b.n
    if (b.fit && b.fit in fit) fit[b.fit as keyof typeof fit] += b.n
  }
  return {
    ...toCard(p as unknown as CardRow),
    description: p.description as string, optionLabel: p.option_label as string | null, tags: p.tags as string[], images: (p.images as string[]) ?? [],
    returnable: p.returnable as boolean, categoryName: p.category_name as string,
    seller: { id: p.seller_id as string, slug: p.seller_slug as string, name: p.seller_name as string, city: p.seller_city as string, rating: Number(p.seller_rating), isSeed: p.seller_is_seed as boolean },
    variants: variants.map((v) => ({ ...v, price: Number(v.price) })),
    ratingBreakdown, fit, reviews: reviews.map(toReview),
    reviewSummary: summary[0] ? { ...summary[0].summary, count: summary[0].review_count } : null,
    sizeAdvice: user ? await sizeAdviceFor(sql, user.id, p.id as string) : null,
    similar: similar.map(toCard),
  }
}

async function moreReviews(slug: string, search: URLSearchParams): Promise<{ reviews: Review[] }> {
  const offset = Math.max(0, Math.min(5000, Number(search.get('offset')) || 0))
  const sort = (search.get('sort') ?? 'new') as keyof typeof REVIEW_SORT
  const order = REVIEW_SORT[sort] ?? REVIEW_SORT.new
  const rows = (await db().query(
    `SELECT * FROM (SELECT rv.* FROM reviews rv JOIN products p ON p.id = rv.product_id WHERE p.slug = $1) t ORDER BY ${order} LIMIT 8 OFFSET ${offset}`,
    [slug],
  )) as ReviewRow[]
  return { reviews: rows.map(toReview) }
}

/** A shop's public page header. Its products come from the listing with ?seller=<slug>. */
async function shop(slug: string) {
  const rows = (await db()`SELECT s.slug, s.name, s.city, s.description, s.logo, s.is_seed, s.created_at,
      coalesce(s.rating, (SELECT round(avg(rv.rating), 1) FROM reviews rv JOIN products p ON p.id = rv.product_id WHERE p.seller_id = s.id)) AS rating,
      (SELECT count(*)::int FROM products p WHERE p.seller_id = s.id AND p.listed) AS products
    FROM sellers s WHERE s.slug = ${slug}`) as Record<string, unknown>[]
  const r = rows[0]
  if (!r) throw new HttpError(404, 'This shop does not exist.')
  return {
    shop: { slug: r.slug, name: r.name, city: r.city, description: r.description, logo: r.logo, isSeed: r.is_seed,
      rating: r.rating === null ? null : Number(r.rating), products: r.products, since: new Date(r.created_at as string).toISOString() },
  }
}
