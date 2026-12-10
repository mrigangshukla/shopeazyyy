// The nightly reset (03:00 IST, netlify/functions/nightly-reset.ts; also a button in /admin).
// The three shared demo accounts go back to their seeded state: their orders, chats, tickets,
// notes, reviews, addresses, uploads and listings are replaced by freshly generated ones, with
// dates moved up to now. The seed shops' stock goes back to its starting level. Real accounts are
// never touched.
//
// The seed generator is deterministic (same IDs and contents for any date, only the dates move),
// so the demo accounts look exactly as they did on day one.
import type { NeonQueryFunction } from '@neondatabase/serverless'
import { generate } from '../../shared/seed/generate.ts'
import { destroy } from './cloudinary.ts'

type Sql = NeonQueryFunction<false, false>
type Row = Record<string, unknown>

/** One parameterised multi-row INSERT (JSON-able values are passed as they are). */
function insertRows(sql: Sql, table: string, rows: Row[]) {
  const cols = Object.keys(rows[0])
  const params: unknown[] = []
  const tuples = rows.map((row, r) => `(${cols.map((c, j) => { params.push(row[c]); return `$${r * cols.length + j + 1}` }).join(', ')})`)
  return sql.query(`INSERT INTO ${table} (${cols.join(', ')}) VALUES ${tuples.join(', ')}`, params)
}

export interface ResetResult { accounts: string[]; orders: number; conversations: number; photosDeleted: number; restocked: number }

export async function resetDemoAccounts(sql: Sql, now = new Date()): Promise<ResetResult> {
  const data = generate(now)
  const demo = data.users.filter((u) => u.is_demo)
  const ids = demo.map((u) => u.id)
  const mine = <T extends { user_id: string | null }>(rows: T[]) => rows.filter((r) => r.user_id !== null && ids.includes(r.user_id))
  const orders = mine(data.orders)
  const orderIds = new Set(orders.map((o) => o.id))
  const conversations = mine(data.conversations)
  const convIds = new Set(conversations.map((c) => c.id))

  // Photos first (Cloudinary is outside the database). A failed delete only leaves a stray file.
  const photos = (await sql`SELECT public_id FROM uploads WHERE user_id = ANY(${ids})`) as { public_id: string }[]
  let photosDeleted = 0
  for (const p of photos) {
    try {
      await destroy(p.public_id)
      photosDeleted++
    } catch (err) {
      console.error('reset: could not delete photo', p.public_id, err)
    }
  }

  const statements = [
    // Listings from demo shops: delete them, or hide them if someone else already bought one.
    sql`UPDATE products SET hidden = true WHERE seller_id IN (SELECT id FROM sellers WHERE user_id = ANY(${ids}))`,
    sql`DELETE FROM products p WHERE p.seller_id IN (SELECT id FROM sellers WHERE user_id = ANY(${ids}))
        AND NOT EXISTS (SELECT 1 FROM order_items i WHERE i.product_id = p.id)`,
    sql`DELETE FROM sellers s WHERE s.user_id = ANY(${ids}) AND NOT EXISTS (SELECT 1 FROM products p WHERE p.seller_id = s.id)`,
    sql`UPDATE sellers SET user_id = NULL WHERE user_id = ANY(${ids})`,
    // Everything else they created (items, refunds, messages, turns, actions and ticket messages cascade).
    sql`DELETE FROM uploads WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM upload_reports WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM orders WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM tickets WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM conversations WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM notifications WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM personas WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM addresses WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM reviews WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM cart_items WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM wishlist WHERE user_id = ANY(${ids})`,
    sql`DELETE FROM stock_holds WHERE user_id = ANY(${ids})`,
    ...demo.map((u) => sql`UPDATE users SET name = ${u.name}, phone = ${u.phone}, wallet_balance = ${u.wallet_balance}, avatar = NULL,
        failed_logins = 0, locked_until = NULL, persona_learning = true WHERE id = ${u.id}`),
  ]
  // The seeded versions, with today's dates.
  const add = (table: string, rows: Row[]) => { if (rows.length) statements.push(insertRows(sql, table, rows)) }
  add('addresses', mine(data.addresses) as never)
  add('orders', orders.map((o) => ({ ...o, address: JSON.stringify(o.address) })))
  add('order_items', data.orderItems.filter((i) => orderIds.has(i.order_id)) as never)
  add('refunds', data.refunds.filter((r) => orderIds.has(r.order_id)) as never)
  add('reviews', mine(data.reviews) as never)
  add('personas', mine(data.personas).map((p) => ({ ...p, data: JSON.stringify(p.data) })))
  add('conversations', conversations.map((c) => ({ ...c, persona_at: c.ended_at })) as never)
  add('messages', data.messages.filter((m) => convIds.has(m.conversation_id)) as never)
  // Seed shops' stock back to its starting level (real sellers manage their own).
  statements.push(sql`UPDATE variants v SET stock = v.base_stock FROM products p JOIN sellers s ON s.id = p.seller_id
      WHERE v.product_id = p.id AND s.is_seed AND v.stock <> v.base_stock RETURNING v.id`)

  const results = await sql.transaction(statements)
  const restocked = (results[results.length - 1] as unknown[]).length
  return { accounts: demo.map((u) => u.username), orders: orders.length, conversations: conversations.length, photosDeleted, restocked }
}
