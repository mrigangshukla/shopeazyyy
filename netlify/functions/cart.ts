// /api/cart/*: the signed-in shopper's cart, plus a public preview for guest carts kept in the browser.
// The cart never reserves stock; that happens at "Proceed to pay" (see checkout.ts).
import type { Config } from '@netlify/functions'
import { cartMergeSchema, cartSetSchema, MAX_QTY } from '../../shared/shop.ts'
import { LINE_COLUMNS, toLine, type LineRow } from '../lib/cart-sql.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, json } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'

export const config: Config = { path: ['/api/cart', '/api/cart/*'] }

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const action = new URL(req.url).pathname.replace(/^\/api\/cart\/?/, '')
    const sql = db()

    // Guest carts live in localStorage; this turns {variantId, qty} pairs into display lines.
    if (action === 'preview' && req.method === 'POST') {
      const { items } = await body(req, cartMergeSchema)
      if (!items.length) return json({ lines: [] })
      const rows = (await sql.query(
        `SELECT ${LINE_COLUMNS}, x.qty FROM jsonb_to_recordset($1::jsonb) AS x("variantId" text, qty int)
         JOIN variants v ON v.id = x."variantId" JOIN products p ON p.id = v.product_id JOIN sellers s ON s.id = p.seller_id
         WHERE p.listed AND NOT v.retired`,
        [JSON.stringify(items)],
      )) as LineRow[]
      return json({ lines: rows.map(toLine) })
    }

    const user = await requireUser(req)
    const lines = async () => {
      const [, rows] = (await sql.transaction([
        sql`SELECT release_expired_holds()`,
        sql.query(
          `SELECT ${LINE_COLUMNS}, c.qty FROM cart_items c JOIN variants v ON v.id = c.variant_id
           JOIN products p ON p.id = v.product_id JOIN sellers s ON s.id = p.seller_id
           WHERE c.user_id = $1 AND p.listed ORDER BY c.added_at`,
          [user.id],
        ),
      ])) as [unknown, LineRow[]]
      return json({ lines: rows.map(toLine) })
    }

    if (req.method === 'GET' && action === '') return lines()
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')

    switch (action) {
      case 'set': {
        const { variantId, qty } = await body(req, cartSetSchema)
        if (qty === 0) {
          await sql`DELETE FROM cart_items WHERE user_id = ${user.id} AND variant_id = ${variantId}`
          return lines()
        }
        const v = (await sql`SELECT v.stock FROM variants v JOIN products p ON p.id = v.product_id WHERE v.id = ${variantId} AND p.listed AND NOT v.retired`) as { stock: number }[]
        if (!v.length) throw new HttpError(404, 'That item is no longer available.')
        if (v[0].stock < 1) throw new HttpError(409, 'Sorry, that one just sold out.')
        const capped = Math.min(qty, v[0].stock)
        await sql`INSERT INTO cart_items (user_id, variant_id, qty) VALUES (${user.id}, ${variantId}, ${capped})
          ON CONFLICT (user_id, variant_id) DO UPDATE SET qty = EXCLUDED.qty`
        return lines()
      }
      case 'merge': {
        // After signing in, add the guest cart to the saved one (quantities add up, capped by stock).
        const { items: raw } = await body(req, cartMergeSchema)
        // one row per variant, or Postgres refuses to upsert the same row twice in one statement
        const merged = new Map<string, number>()
        for (const i of raw) merged.set(i.variantId, (merged.get(i.variantId) ?? 0) + i.qty)
        const items = [...merged].map(([variantId, qty]) => ({ variantId, qty }))
        if (items.length) {
          await sql.query(
            `INSERT INTO cart_items (user_id, variant_id, qty)
             SELECT $1, v.id, least(x.qty, ${MAX_QTY}, v.stock) FROM jsonb_to_recordset($2::jsonb) AS x("variantId" text, qty int)
             JOIN variants v ON v.id = x."variantId" WHERE v.stock > 0 AND NOT v.retired
             ON CONFLICT (user_id, variant_id) DO UPDATE
               SET qty = least(cart_items.qty + EXCLUDED.qty, ${MAX_QTY}, (SELECT stock FROM variants WHERE id = EXCLUDED.variant_id))`,
            [user.id, JSON.stringify(items)],
          )
        }
        return lines()
      }
      case 'clear':
        await sql`DELETE FROM cart_items WHERE user_id = ${user.id}`
        return lines()
      default:
        throw new HttpError(404, 'Not found')
    }
  })
