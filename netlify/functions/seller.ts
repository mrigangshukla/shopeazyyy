// /api/seller/*: a signed-in person's own shop.
//   GET    /api/seller                     dashboard: shop, listings, order lines, earnings
//   POST   /api/seller/shop                open the shop, or edit its details
//   GET    /api/seller/listings/:id        one listing, for the edit form
//   POST   /api/seller/listings            new listing (goes live straight away)
//   POST   /api/seller/listings/:id        save changes
//   POST   /api/seller/listings/:id/pause  {paused}
//   DELETE /api/seller/listings/:id        only if nobody has ordered it yet
import type { Config } from '@netlify/functions'
import { earnings, listingSchema, MAX_LISTINGS, pauseSchema, shopSchema, slugify, type SellerListing, type SellerOrderLine, type SellerShop } from '../../shared/market.ts'
import { orderStatus } from '../../shared/orders.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, json } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'
import { attachUploads, checkUploads, claimUploads, dropUnused, PLACEHOLDER_IMAGE } from '../lib/uploads.ts'

export const config: Config = { path: ['/api/seller', '/api/seller/*'] }

const LISTINGS_PER_HOUR = 10

interface ShopRow { id: string; slug: string; name: string; city: string; description: string; logo: string | null; rating: string | null; is_seed: boolean; created_at: string | Date }
const toShop = (s: ShopRow): SellerShop => ({
  id: s.id, slug: s.slug, name: s.name, city: s.city, description: s.description, logo: s.logo,
  rating: s.rating === null ? null : Number(s.rating), isSeed: s.is_seed, createdAt: new Date(s.created_at).toISOString(),
})

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const user = await requireUser(req)
    const sql = db()
    const [section, id, sub] = new URL(req.url).pathname.replace(/^\/api\/seller\/?/, '').split('/')
    const [shopRow] = (await sql`SELECT * FROM sellers WHERE user_id = ${user.id}`) as ShopRow[]

    if (req.method === 'GET' && !section) {
      if (!shopRow) return json({ shop: null, listings: [], orders: [], earnings: earnings([]) })
      return json(await dashboard(shopRow))
    }

    if (req.method === 'POST' && section === 'shop') {
      const s = await body(req, shopSchema)
      const logo = s.logo ?? null
      if (shopRow) {
        if (logo) await claimUploads(user.id, 'seller_logo', [logo], shopRow.id)
        const [row] = (await sql`UPDATE sellers SET name = ${s.name}, city = ${s.city}, description = ${s.description}, logo = ${logo} WHERE id = ${shopRow.id} RETURNING *`) as ShopRow[]
        await dropUnused('seller_logo', shopRow.id, logo ? [logo] : [])
        return json({ shop: toShop(row) })
      }
      const [{ n }] = (await sql`SELECT nextval('seller_number_seq')::int AS n`) as { n: number }[]
      const sellerId = `S${n}`
      if (logo) await checkUploads(user.id, 'seller_logo', [logo], sellerId)
      const slug = await freeSlug(slugify(s.name) || 'shop')
      const [row] = (await sql`INSERT INTO sellers (id, user_id, slug, name, city, description, logo, is_seed)
        VALUES (${sellerId}, ${user.id}, ${slug}, ${s.name}, ${s.city}, ${s.description}, ${logo}, false) RETURNING *`) as ShopRow[]
      if (logo) await attachUploads(user.id, [logo], sellerId)
      return json({ shop: toShop(row) }, 201)
    }

    if (section !== 'listings') throw new HttpError(404, 'Not found')
    if (!shopRow) throw new HttpError(400, 'Open your shop first.')
    const sellerId = shopRow.id

    // ---- one listing ----
    if (id) {
      const [p] = (await sql`SELECT * FROM products WHERE id = ${id} AND seller_id = ${sellerId}`) as Record<string, unknown>[]
      if (!p) throw new HttpError(404, 'Listing not found')

      if (req.method === 'GET' && !sub) {
        const variants = await sql`SELECT id, color, size, option, price_delta AS "priceDelta", stock FROM variants WHERE product_id = ${id} AND NOT retired ORDER BY id`
        const images = [p.image as string, ...((p.images as string[]) ?? [])].filter((u) => u !== PLACEHOLDER_IMAGE)
        return json({
          listing: {
            id, slug: p.slug, name: p.name, categoryId: p.category_id, type: p.type, brand: p.brand, description: p.description,
            mrp: p.mrp, price: p.price, optionLabel: p.option_label, tags: p.tags, images, variants, paused: p.paused, hidden: p.hidden,
          },
        })
      }

      if (req.method === 'POST' && sub === 'pause') {
        const { paused } = await body(req, pauseSchema)
        if (!paused && p.image === PLACEHOLDER_IMAGE) throw new HttpError(400, 'Add a photo before putting this back on sale.')
        await sql`UPDATE products SET paused = ${paused}, updated_at = now() WHERE id = ${id}`
        return json({ ok: true, paused })
      }

      if (req.method === 'DELETE' && !sub) {
        const [{ sold }] = (await sql`SELECT EXISTS (SELECT 1 FROM order_items WHERE product_id = ${id}) AS sold`) as { sold: boolean }[]
        if (sold) throw new HttpError(409, 'This listing has orders, so it can only be paused, not deleted.')
        await sql`DELETE FROM products WHERE id = ${id}`
        await dropUnused('listing', id, [])
        return json({ ok: true })
      }

      if (req.method === 'POST' && !sub) {
        const l = await body(req, listingSchema)
        await checkCategory(l.categoryId)
        await claimUploads(user.id, 'listing', l.images, id)

        const current = (await sql`SELECT v.id, EXISTS (SELECT 1 FROM order_items oi WHERE oi.variant_id = v.id) OR EXISTS (SELECT 1 FROM stock_holds h WHERE h.variant_id = v.id AND h.status = 'open') AS used
          FROM variants v WHERE v.product_id = ${id}`) as { id: string; used: boolean }[]
        const known = new Set(current.map((v) => v.id))
        for (const v of l.variants) if (v.id && !known.has(v.id)) throw new HttpError(400, 'One of the variants does not belong to this listing.')
        const kept = new Set(l.variants.map((v) => v.id).filter(Boolean))
        const removed = current.filter((v) => !kept.has(v.id))
        let next = current.length

        const [main, ...rest] = l.images
        await sql.transaction([
          sql`UPDATE products SET name = ${l.name}, category_id = ${l.categoryId}, type = ${l.type}, brand = ${l.brand}, description = ${l.description},
                mrp = ${l.mrp}, price = ${l.price}, option_label = ${l.optionLabel}, tags = ${l.tags}, image = ${main}, images = ${rest}, updated_at = now()
              WHERE id = ${id}`,
          ...l.variants.map((v) =>
            v.id
              ? sql`UPDATE variants SET color = ${v.color}, size = ${v.size}, option = ${v.option}, price_delta = ${v.priceDelta}, stock = ${v.stock}, base_stock = ${v.stock}, retired = false WHERE id = ${v.id}`
              : sql`INSERT INTO variants (id, product_id, color, size, option, price_delta, stock, base_stock)
                    VALUES (${`${id}-V${++next}`}, ${id}, ${v.color}, ${v.size}, ${v.option}, ${v.priceDelta}, ${v.stock}, ${v.stock})`,
          ),
          // removed variants that were bought (or are mid-checkout) stay for those orders, unsold ones go
          ...removed.map((v) => (v.used ? sql`UPDATE variants SET retired = true, stock = 0, base_stock = 0 WHERE id = ${v.id}` : sql`DELETE FROM variants WHERE id = ${v.id}`)),
          ...removed.filter((v) => v.used).map((v) => sql`DELETE FROM cart_items WHERE variant_id = ${v.id}`),
        ])
        await dropUnused('listing', id, l.images)
        return json({ ok: true, id, slug: p.slug })
      }
      throw new HttpError(405, 'Method not allowed')
    }

    // ---- new listing ----
    if (req.method === 'POST') {
      const l = await body(req, listingSchema)
      await checkCategory(l.categoryId)
      const [{ total, recent }] = (await sql`SELECT count(*)::int AS total, count(*) FILTER (WHERE created_at > now() - interval '1 hour')::int AS recent
        FROM products WHERE seller_id = ${sellerId}`) as { total: number; recent: number }[]
      if (total >= MAX_LISTINGS) throw new HttpError(400, `A shop can have up to ${MAX_LISTINGS} listings in this demo.`)
      if (recent >= LISTINGS_PER_HOUR) throw new HttpError(429, 'You have added a lot of listings in the last hour. Please try again later.')

      const [{ n }] = (await sql`SELECT nextval('product_number_seq')::int AS n`) as { n: number }[]
      const pid = `P${n}`
      const slug = `${slugify(l.name) || 'product'}-${pid.toLowerCase()}`
      await checkUploads(user.id, 'listing', l.images, pid)
      const [main, ...rest] = l.images
      await sql.transaction([
        sql`INSERT INTO products (id, slug, name, category_id, type, brand, description, mrp, price, image, images, tags, option_label, seller_id)
            VALUES (${pid}, ${slug}, ${l.name}, ${l.categoryId}, ${l.type}, ${l.brand}, ${l.description}, ${l.mrp}, ${l.price}, ${main}, ${rest}, ${l.tags}, ${l.optionLabel}, ${sellerId})`,
        ...l.variants.map(
          (v, i) => sql`INSERT INTO variants (id, product_id, color, size, option, price_delta, stock, base_stock)
                        VALUES (${`${pid}-V${i + 1}`}, ${pid}, ${v.color}, ${v.size}, ${v.option}, ${v.priceDelta}, ${v.stock}, ${v.stock})`,
        ),
      ])
      await attachUploads(user.id, l.images, pid)
      return json({ ok: true, id: pid, slug }, 201)
    }
    throw new HttpError(405, 'Method not allowed')
  })

async function checkCategory(id: string) {
  const rows = await db()`SELECT 1 FROM categories WHERE id = ${id}`
  if (!rows.length) throw new HttpError(400, 'Choose a category', { categoryId: 'Choose a category' })
}

/** "chai-corner", or "chai-corner-2" if that's taken. */
async function freeSlug(base: string): Promise<string> {
  const taken = new Set(((await db()`SELECT slug FROM sellers WHERE slug = ${base} OR slug LIKE ${base + '-%'}`) as { slug: string }[]).map((r) => r.slug))
  if (!taken.has(base)) return base
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`
}

async function dashboard(shop: ShopRow) {
  const sql = db()
  const [listings, lines] = (await sql.transaction([
    sql`SELECT p.id, p.slug, p.name, p.image, p.price, p.mrp, p.sales_count, p.paused, p.hidden, p.category_id, p.updated_at,
          coalesce(sum(v.stock) FILTER (WHERE NOT v.retired), 0)::int AS stock, count(v.id) FILTER (WHERE NOT v.retired)::int AS variant_count
        FROM products p LEFT JOIN variants v ON v.product_id = p.id
        WHERE p.seller_id = ${shop.id} GROUP BY p.id ORDER BY p.updated_at DESC`,
    sql`SELECT oi.order_id, oi.status AS item_status, oi.name, oi.variant_label, oi.qty, oi.unit_price,
          o.placed_at, o.shipped_at, o.out_for_delivery_at, o.delivered_at, o.cancelled_at, o.payment_status, o.address->>'city' AS city
        FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
        WHERE p.seller_id = ${shop.id} ORDER BY o.placed_at DESC, oi.id LIMIT 300`,
  ])) as [Record<string, unknown>[], Record<string, unknown>[]]

  const now = new Date()
  const orders: SellerOrderLine[] = lines.map((l) => {
    const status = orderStatus(
      { placed_at: new Date(l.placed_at as string), shipped_at: new Date(l.shipped_at as string), out_for_delivery_at: new Date(l.out_for_delivery_at as string), delivered_at: new Date(l.delivered_at as string), cancelled_at: l.cancelled_at ? new Date(l.cancelled_at as string) : null },
      now,
    )
    const itemStatus = l.item_status as string
    const earnsNothing = status === 'cancelled' || ['cancelled', 'returned'].includes(itemStatus) || ['failed', 'refunded'].includes(l.payment_status as string)
    return {
      orderId: l.order_id as string, placedAt: new Date(l.placed_at as string).toISOString(), status, itemStatus,
      name: l.name as string, variantLabel: l.variant_label as string, qty: l.qty as number, unitPrice: l.unit_price as number,
      buyerCity: (l.city as string) ?? '', payout: earnsNothing ? 'none' : status === 'delivered' ? 'paid' : 'pending',
    }
  })
  const out: SellerListing[] = listings.map((p) => ({
    id: p.id as string, slug: p.slug as string, name: p.name as string, image: p.image as string, price: p.price as number, mrp: p.mrp as number,
    stock: p.stock as number, variantCount: p.variant_count as number, sold: p.sales_count as number, paused: p.paused as boolean, hidden: p.hidden as boolean,
    categoryId: p.category_id as string, updatedAt: new Date(p.updated_at as string).toISOString(),
  }))
  return { shop: toShop(shop), listings: out, orders, earnings: earnings(orders) }
}
