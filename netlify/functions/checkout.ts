// /api/checkout/*: reserve stock for 10 minutes, then pay (fake) to turn the hold into an order.
//   POST hold    { addressId }                 → reserves the whole cart or reports what ran short
//   GET  hold/ID                                → state of a hold (for reloads)
//   POST pay     { holdId, method, simulate }   → order, or a simulated failure that releases the hold
//   POST cancel  { holdId }                     → shopper went back; stock is released
import type { Config } from '@netlify/functions'
import { randomBytes } from 'node:crypto'
import { fastTimeline } from '../../shared/orders.ts'
import { cartTotals, holdSchema, HOLD_MINUTES, paySchema, variantLabel } from '../../shared/shop.ts'
import { LINE_COLUMNS, toLine, type LineRow } from '../lib/cart-sql.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, json } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'

export const config: Config = { path: '/api/checkout/*' }

const COURIERS = ['Delhivery', 'Blue Dart', 'Ekart', 'Xpressbees']
const HOLD_GONE = 'Your 10-minute hold ran out, so the items went back on sale. Go back to your cart to try again.'

interface HoldRow extends LineRow { held_price: number; status: string; expires_at: string | Date; address: Record<string, unknown>; order_id: string | null }

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const user = await requireUser(req)
    const sql = db()
    const [action, holdParam] = new URL(req.url).pathname.replace(/^\/api\/checkout\/?/, '').split('/')

    const loadHold = async (groupId: string) => {
      const [, rows] = (await sql.transaction([
        sql`SELECT release_expired_holds()`,
        sql.query(
          `SELECT ${LINE_COLUMNS}, h.qty, h.unit_price AS held_price, h.status, h.expires_at, h.address, h.order_id
           FROM stock_holds h JOIN variants v ON v.id = h.variant_id JOIN products p ON p.id = v.product_id JOIN sellers s ON s.id = p.seller_id
           WHERE h.group_id = $1 AND h.user_id = $2 ORDER BY v.id`,
          [groupId, user.id],
        ),
      ])) as [unknown, HoldRow[]]
      return rows
    }
    const describe = (groupId: string, rows: HoldRow[]) => {
      const lines = rows.map((r) => ({ ...toLine(r), unitPrice: Number(r.held_price) }))
      return { holdId: groupId, status: rows[0]?.status ?? 'missing', expiresAt: rows[0] ? new Date(rows[0].expires_at).toISOString() : null, orderId: rows[0]?.order_id ?? null, address: rows[0]?.address ?? null, lines, totals: cartTotals(lines) }
    }

    if (req.method === 'GET' && action === 'hold' && holdParam) {
      const rows = await loadHold(holdParam)
      if (!rows.length) throw new HttpError(404, 'Checkout not found')
      return json(describe(holdParam, rows))
    }
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')

    switch (action) {
      case 'hold': {
        const { addressId } = await body(req, holdSchema)
        const addr = (await sql`SELECT full_name, phone, line1, line2, city, state, pincode FROM addresses WHERE id = ${addressId} AND user_id = ${user.id}`) as Record<string, unknown>[]
        if (!addr.length) throw new HttpError(400, 'Choose a delivery address', { addressId: 'Choose a delivery address' })
        const cart = (await sql.query(
          `SELECT ${LINE_COLUMNS}, c.qty FROM cart_items c JOIN variants v ON v.id = c.variant_id JOIN products p ON p.id = v.product_id
           JOIN sellers s ON s.id = p.seller_id WHERE c.user_id = $1 AND NOT p.hidden ORDER BY v.id`,
          [user.id],
        )) as LineRow[]
        if (!cart.length) throw new HttpError(400, 'Your cart is empty.')

        // Release any earlier unfinished checkout by this shopper, so holds don't stack up.
        const open = (await sql`SELECT DISTINCT group_id FROM stock_holds WHERE user_id = ${user.id} AND status = 'active'`) as { group_id: string }[]
        if (open.length) await sql.transaction(open.map((o) => sql`SELECT release_hold(${o.group_id}, ${user.id})`))

        const groupId = `H${randomBytes(8).toString('hex')}`
        // Lines are sorted by variant id so concurrent checkouts lock rows in the same order (no deadlocks).
        const items = cart.map((l) => ({ variant_id: l.variant_id, qty: l.qty, unit_price: Number(l.unit_price) }))
        try {
          await sql`SELECT place_hold(${groupId}, ${user.id}, ${JSON.stringify(items)}::jsonb, ${JSON.stringify(addr[0])}::jsonb, ${HOLD_MINUTES})`
        } catch (err) {
          const m = /insufficient_stock:([^:]+):(\d+)/.exec(String((err as Error).message))
          if (!m) throw err
          const line = cart.find((l) => l.variant_id === m[1])
          const available = Number(m[2])
          const name = line ? `${line.name} (${variantLabel(line)})` : 'One item'
          throw new HttpError(409, available === 0 ? `${name} just sold out.` : `Only ${available} left of ${name}.`, { [m[1]]: String(available) })
        }
        return json(describe(groupId, await loadHold(groupId)), 201)
      }

      case 'cancel': {
        const { holdId } = await body(req, paySchema.pick({ holdId: true }))
        await sql`SELECT release_hold(${holdId}, ${user.id})`
        return json({ ok: true })
      }

      case 'pay': {
        const { holdId, method, simulate } = await body(req, paySchema)
        const rows = await loadHold(holdId)
        if (!rows.length) throw new HttpError(404, 'Checkout not found')
        if (rows[0].status === 'converted') return json({ orderId: rows[0].order_id })
        if (rows[0].status !== 'active') throw new HttpError(410, HOLD_GONE)
        const { total } = cartTotals(rows.map((r) => ({ unitPrice: Number(r.held_price), qty: r.qty })))
        const attemptId = `PA${randomBytes(6).toString('hex').toUpperCase()}`

        if (method !== 'cod' && simulate !== 'none') {
          const deducted = simulate === 'deducted'
          await sql.transaction([
            sql`SELECT release_hold(${holdId}, ${user.id})`,
            sql`INSERT INTO payment_attempts (id, user_id, hold_group, method, amount, status, refund_status)
                VALUES (${attemptId}, ${user.id}, ${holdId}, ${method}, ${total}, ${deducted ? 'failed_deducted' : 'declined'}, ${deducted ? 'auto_refund_initiated' : null})`,
          ])
          return json(
            {
              error: deducted
                ? `The payment failed after ₹${total.toLocaleString('en-IN')} left your account. It's being refunded automatically and should be back in 2–3 working days. Your items are back in your cart.`
                : 'Your bank declined the payment, and nothing was charged. Your items are still in your cart.',
              deducted,
              attemptId,
            },
            402,
          )
        }

        const [{ n }] = (await sql`SELECT nextval('order_number_seq')::int AS n`) as { n: number }[]
        const orderId = `SEZ-${n}`
        const t = fastTimeline(new Date())
        const subtotal = rows.reduce((s, r) => s + Number(r.held_price) * r.qty, 0)
        const fee = total - subtotal
        const courier = COURIERS[n % COURIERS.length]
        const tracking = randomBytes(6).toString('hex').toUpperCase()
        await sql.transaction([
          // Raises if the hold expired in the meantime, which rolls back everything below.
          sql`SELECT convert_hold(${holdId}, ${user.id}, ${orderId})`,
          sql`INSERT INTO orders (id, user_id, email, address, payment_method, payment_status, subtotal, delivery_fee, total, courier, tracking_number,
                placed_at, shipped_at, out_for_delivery_at, delivered_at)
              VALUES (${orderId}, ${user.id}, ${user.email}, ${JSON.stringify(rows[0].address)}::jsonb, ${method}, ${method === 'cod' ? 'cod_pending' : 'paid'},
                ${subtotal}, ${fee}, ${total}, ${courier}, ${tracking}, ${t.placed_at}, ${t.shipped_at}, ${t.out_for_delivery_at}, ${t.delivered_at})`,
          sql`INSERT INTO order_items (id, order_id, product_id, variant_id, name, variant_label, qty, unit_price)
              SELECT ${orderId} || '-' || row_number() OVER (ORDER BY h.variant_id), ${orderId}, p.id, v.id, p.name,
                     concat_ws(' / ', v.color, v.size, v.option), h.qty, h.unit_price
              FROM stock_holds h JOIN variants v ON v.id = h.variant_id JOIN products p ON p.id = v.product_id
              WHERE h.group_id = ${holdId} AND h.order_id = ${orderId}`,
          sql`UPDATE products p SET sales_count = sales_count + x.q
              FROM (SELECT v.product_id, sum(h.qty)::int AS q FROM stock_holds h JOIN variants v ON v.id = h.variant_id WHERE h.group_id = ${holdId} GROUP BY v.product_id) x
              WHERE p.id = x.product_id`,
          sql`INSERT INTO payment_attempts (id, user_id, hold_group, method, amount, status, order_id)
              VALUES (${attemptId}, ${user.id}, ${holdId}, ${method}, ${total}, 'success', ${orderId})`,
          sql`DELETE FROM cart_items c USING stock_holds h WHERE h.group_id = ${holdId} AND c.user_id = ${user.id} AND c.variant_id = h.variant_id`,
        ]).catch((err: Error) => {
          if (String(err.message).includes('hold_expired')) throw new HttpError(410, HOLD_GONE)
          throw err
        })
        return json({ orderId }, 201)
      }

      default:
        throw new HttpError(404, 'Not found')
    }
  })
