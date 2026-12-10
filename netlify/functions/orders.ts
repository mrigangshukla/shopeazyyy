// /api/orders/*: the signed-in shopper's orders. Status comes from the order's timestamps.
import type { Config } from '@netlify/functions'
import { orderStatus } from '../../shared/orders.ts'
import { db } from '../lib/db.ts'
import { handle, HttpError, json } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'

export const config: Config = { path: ['/api/orders', '/api/orders/*'] }

interface OrderRow {
  id: string; address: Record<string, unknown>; payment_method: string; payment_status: string; subtotal: number; delivery_fee: number; total: number
  courier: string; tracking_number: string; placed_at: string; shipped_at: string; out_for_delivery_at: string; delivered_at: string; cancelled_at: string | null
}

function summary(o: OrderRow, now: Date) {
  const times = {
    placed_at: new Date(o.placed_at), shipped_at: new Date(o.shipped_at), out_for_delivery_at: new Date(o.out_for_delivery_at),
    delivered_at: new Date(o.delivered_at), cancelled_at: o.cancelled_at ? new Date(o.cancelled_at) : null,
  }
  const status = orderStatus(times, now)
  return {
    id: o.id, status, total: o.total, subtotal: o.subtotal, deliveryFee: o.delivery_fee, paymentMethod: o.payment_method, paymentStatus: o.payment_status,
    courier: o.courier, trackingNumber: o.tracking_number, address: o.address,
    timeline: [
      { step: 'placed', label: 'Order placed', at: times.placed_at.toISOString(), done: true },
      { step: 'shipped', label: 'Shipped', at: times.shipped_at.toISOString(), done: now >= times.shipped_at },
      { step: 'out_for_delivery', label: 'Out for delivery', at: times.out_for_delivery_at.toISOString(), done: now >= times.out_for_delivery_at },
      { step: 'delivered', label: 'Delivered', at: times.delivered_at.toISOString(), done: now >= times.delivered_at },
    ].map((t) => (status === 'cancelled' && t.step !== 'placed' ? { ...t, done: false } : t)),
    cancelledAt: times.cancelled_at?.toISOString() ?? null,
    placedAt: times.placed_at.toISOString(),
  }
}

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
    const user = await requireUser(req)
    const sql = db()
    const id = new URL(req.url).pathname.replace(/^\/api\/orders\/?/, '')
    const now = new Date()
    // Moves picked-up returns and due refunds along (fast demo timeline; see 006_sylvie.sql).
    await sql`SELECT settle_returns()`

    if (!id) {
      const rows = (await sql`SELECT o.*, (SELECT json_agg(json_build_object('name', i.name, 'image', p.image, 'qty', i.qty) ORDER BY i.id)
          FROM order_items i JOIN products p ON p.id = i.product_id WHERE i.order_id = o.id) AS items
        FROM orders o WHERE o.user_id = ${user.id} ORDER BY o.placed_at DESC LIMIT 50`) as (OrderRow & { items: unknown[] })[]
      return json({ orders: rows.map((o) => ({ ...summary(o, now), items: o.items })) })
    }

    const [orders, items, refunds] = (await sql.transaction([
      sql`SELECT * FROM orders WHERE id = ${id} AND user_id = ${user.id}`,
      sql`SELECT i.id, i.name, i.variant_label, i.qty, i.unit_price, i.status, p.slug, p.image, s.name AS seller_name
          FROM order_items i JOIN orders o ON o.id = i.order_id JOIN products p ON p.id = i.product_id JOIN sellers s ON s.id = p.seller_id
          WHERE i.order_id = ${id} AND o.user_id = ${user.id} ORDER BY i.id`,
      sql`SELECT r.id, r.item_id, r.amount, r.method, r.status, r.reason, r.created_at FROM refunds r JOIN orders o ON o.id = r.order_id
          WHERE r.order_id = ${id} AND o.user_id = ${user.id} ORDER BY r.created_at, r.id`,
    ])) as [OrderRow[], Record<string, unknown>[], Record<string, unknown>[]]
    // Someone else's order looks exactly like a missing one.
    if (!orders.length) throw new HttpError(404, 'Order not found')
    return json({
      order: {
        ...summary(orders[0], now),
        items: items.map((i) => ({ id: i.id, name: i.name, variantLabel: i.variant_label, qty: i.qty, unitPrice: i.unit_price, status: i.status, slug: i.slug, image: i.image, sellerName: i.seller_name })),
        refunds: refunds.map((r) => ({ id: r.id, itemId: r.item_id, amount: r.amount, method: r.method, status: r.status, reason: r.reason, createdAt: r.created_at })),
      },
    })
  })
