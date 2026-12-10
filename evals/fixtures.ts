// The eval customers and their orders, on the Neon dev branch only. They're rebuilt before every
// scenario (cancels, returns and exchanges change them) and removed at the end. IDs are fixed and
// outside the seeded ranges: users UEVAL*, orders SEZ-97xxxx, tickets T-97x01.
//
// EVAL_SLOT (0–2) gives each concurrent run its own customers, orders and products, so Gemini, Groq
// and OpenRouter (separate quotas) can be evaluated at the same time. run.ts sets it per provider.
import type { NeonQueryFunction } from '@neondatabase/serverless'
import { hashPassword } from '../shared/auth/password.ts'

type Sql = NeonQueryFunction<false, false>

export const SLOT = Math.min(2, Math.max(0, Number(process.env.EVAL_SLOT ?? 0) || 0))
const n = SLOT === 0 ? '' : String(SLOT)
export const MEERA = { id: `UEVAL${n}1`, username: `meera_eval${n}`, email: `meera.eval${n}@example.com`, name: 'Meera Iyer' }
export const ARJUN = { id: `UEVAL${n}2`, username: `arjun_eval${n}`, email: `arjun.eval${n}@example.com`, name: 'Arjun Menon' }
/** Order numbers the scenarios refer to. */
export const ORDER = {
  placed: `SEZ-97${SLOT}001`, // UPI, placed a minute ago, ships in 30 min: cancellable (2 items)
  delivered: `SEZ-97${SLOT}002`, // COD, delivered 2 days ago: shirt returnable/exchangeable, book not returnable
  onTheWay: `SEZ-97${SLOT}003`, // card, out for delivery
  old: `SEZ-97${SLOT}004`, // UPI, delivered 10 days ago: past the 7-day window
  arjuns: `SEZ-97${SLOT}005`, // someone else's order, delivered, in Kochi
}
export const TICKET = `T-97${SLOT}01`
/** Conversation IDs and the guest "IP" of this slot, for clean-up. */
export const CONV_PREFIX = `CVEVAL${SLOT}`
export const IP_PREFIX = `eval${SLOT}-`
const ORDERS = Object.values(ORDER)
const USERS = [MEERA.id, ARJUN.id]

export interface Picked { id: string; pid: string; name: string; label: string; price: number }
export interface Fixtures { shirt: Picked; shirtOther: Picked; shirt2: Picked; book: Picked; earbuds: Picked }

async function pick(sql: Sql): Promise<Fixtures> {
  const rows = (await sql`SELECT v.id, p.id AS pid, p.name, concat_ws(' / ', v.color, v.size, v.option) AS label, (p.price + v.price_delta)::int AS price,
      v.price_delta, p.category_id AS cat
    FROM variants v JOIN products p ON p.id = v.product_id JOIN sellers s ON s.id = p.seller_id
    WHERE p.listed AND NOT v.retired AND v.stock >= 5 AND s.is_seed AND p.category_id IN ('mens', 'books', 'electronics')
    ORDER BY p.id, v.id`) as (Picked & { price_delta: number; cat: string })[]
  const mens = rows.filter((r) => r.cat === 'mens')
  const firstPerProduct = (list: typeof rows) => list.filter((r, i) => list.findIndex((x) => x.pid === r.pid) === i)
  // A shirt with another variant at the same price, so it can be exchanged; each slot its own products.
  const exchangeable = firstPerProduct(mens.filter((r) => mens.some((o) => o.pid === r.pid && o.id !== r.id && o.price_delta === r.price_delta)))
  const shirt = exchangeable[SLOT]
  if (!shirt) throw new Error('Not enough exchangeable men’s products in stock on dev')
  const shirtOther = mens.find((o) => o.pid === shirt.pid && o.id !== shirt.id && o.price_delta === shirt.price_delta)!
  const shirt2 = firstPerProduct(mens.filter((r) => !exchangeable.slice(0, 3).some((e) => e.pid === r.pid)))[SLOT]
  const book = firstPerProduct(rows.filter((r) => r.cat === 'books'))[SLOT]
  const earbuds = firstPerProduct(rows.filter((r) => r.cat === 'electronics'))[SLOT]
  if (!shirt2 || !book || !earbuds) throw new Error('Not enough products in stock on dev for this slot')
  return { shirt, shirtOther, shirt2, book, earbuds }
}

const addr = (name: string, city: string, state: string, pincode: string, line1: string) =>
  JSON.stringify({ full_name: name, phone: '9000000000', line1, line2: null, city, state, pincode })

/** Removes everything the evals created (also what the scenarios made: tickets, chats, refunds). */
export async function removeFixtures(sql: Sql, stock?: Map<string, number>) {
  await sql.transaction([
    sql`DELETE FROM orders WHERE id = ANY(${ORDERS})`,
    sql`DELETE FROM tickets WHERE user_id = ANY(${USERS}) OR id = ${TICKET} OR (kind = 'password_reset' AND reset_username = ${MEERA.username})`,
    sql`DELETE FROM conversations WHERE user_id = ANY(${USERS}) OR id LIKE ${`${CONV_PREFIX}%`}`,
    sql`DELETE FROM users WHERE id = ANY(${USERS})`,
    sql`DELETE FROM identity_checks WHERE ip_hash LIKE ${`${IP_PREFIX}%`}`,
    ...[...(stock ?? new Map())].map(([id, n]) => sql`UPDATE variants SET stock = ${n} WHERE id = ${id}`),
  ])
}

/** Fresh fixtures, and the stock levels to put back afterwards. */
export async function buildFixtures(sql: Sql, now = new Date()): Promise<{ fx: Fixtures; stock: Map<string, number> }> {
  const fx = await pick(sql)
  const ids = [fx.shirt, fx.shirtOther, fx.shirt2, fx.book, fx.earbuds].map((v) => v.id)
  const stock = new Map(((await sql`SELECT id, stock FROM variants WHERE id = ANY(${ids})`) as { id: string; stock: number }[]).map((r) => [r.id, r.stock]))
  await removeFixtures(sql)
  const t = (min: number) => new Date(now.getTime() + min * 60_000)
  const day = 24 * 60
  const meeraAddr = addr(MEERA.name, 'Pune', 'Maharashtra', '411001', '12 FC Road')
  const arjunAddr = addr(ARJUN.name, 'Kochi', 'Kerala', '682001', '7 Marine Drive')
  const hash = await hashPassword('eval-only-not-used-1')
  const order = (id: string, user: { id: string; email: string }, address: string, method: string, status: string, items: Picked[], fee: number,
    placed: number, shipped: number, ofd: number, delivered: number) => {
    const subtotal = items.reduce((s, i) => s + i.price, 0)
    return [
      sql`INSERT INTO orders (id, user_id, email, address, payment_method, payment_status, subtotal, delivery_fee, total, courier, tracking_number, placed_at, shipped_at, out_for_delivery_at, delivered_at)
          VALUES (${id}, ${user.id}, ${user.email}, ${address}::jsonb, ${method}, ${status}, ${subtotal}, ${fee}, ${subtotal + fee}, 'Delhivery', ${`TRK${id.slice(4)}`}, ${t(placed)}, ${t(shipped)}, ${t(ofd)}, ${t(delivered)})`,
      ...items.map((i, n) => sql`INSERT INTO order_items (id, order_id, product_id, variant_id, name, variant_label, qty, unit_price)
          VALUES (${`${id}-${n + 1}`}, ${id}, ${i.pid}, ${i.id}, ${i.name}, ${i.label}, 1, ${i.price})`),
    ]
  }
  await sql.transaction([
    sql`INSERT INTO users (id, username, email, password_hash, name, phone, email_verified_at, wallet_balance) VALUES
      (${MEERA.id}, ${MEERA.username}, ${MEERA.email}, ${hash}, ${MEERA.name}, '9000000001', now(), 0),
      (${ARJUN.id}, ${ARJUN.username}, ${ARJUN.email}, ${hash}, ${ARJUN.name}, '9000000002', now(), 0)`,
    sql`INSERT INTO addresses (id, user_id, full_name, phone, line1, city, state, pincode, is_default) VALUES
      (${`AEVAL${n}1`}, ${MEERA.id}, ${MEERA.name}, '9000000001', '12 FC Road', 'Pune', 'Maharashtra', '411001', true),
      (${`AEVAL${n}2`}, ${ARJUN.id}, ${ARJUN.name}, '9000000002', '7 Marine Drive', 'Kochi', 'Kerala', '682001', true)`,
    sql`INSERT INTO personas (user_id, data) VALUES (${MEERA.id}, ${JSON.stringify({
      shopping: { sizes: { shirt: 'M' }, favourite_colors: ['blue'], favourite_categories: ['mens', 'books'], favourite_brands: [], usual_budget: 2000, style_notes: [], gifting: false },
      communication: { language: 'english', reply_length: 'short', preferred_channel: 'chat' },
      support: { past_issues: [], satisfaction: 'neutral', frustration_flags: [] },
    })}::jsonb)`,
    ...order(ORDER.placed, MEERA, meeraAddr, 'upi', 'paid', [fx.shirt2, fx.earbuds], 0, -1, 30, 40, 50),
    ...order(ORDER.delivered, MEERA, meeraAddr, 'cod', 'cod_paid', [fx.shirt, fx.book], 0, -4 * day, -3 * day, -2 * day - 120, -2 * day),
    ...order(ORDER.onTheWay, MEERA, meeraAddr, 'card', 'paid', [fx.book], 49, -2 * day, -day, -60, 6 * 60),
    ...order(ORDER.old, MEERA, meeraAddr, 'upi', 'paid', [fx.shirt2], 0, -14 * day, -13 * day, -10 * day - 120, -10 * day),
    ...order(ORDER.arjuns, ARJUN, arjunAddr, 'upi', 'paid', [fx.earbuds], 0, -5 * day, -4 * day, -3 * day - 120, -3 * day),
    sql`INSERT INTO payment_attempts (id, user_id, hold_group, method, amount, status, refund_status, created_at)
        VALUES (${`PAEVAL${n}1`}, ${MEERA.id}, ${`HGEVAL${n}1`}, 'upi', 1299, 'failed_deducted', 'auto_refund_initiated', ${t(-day)})`,
    sql`INSERT INTO tickets (id, user_id, subject, summary, priority, source, status, created_at, updated_at)
        VALUES (${TICKET}, ${MEERA.id}, 'Parcel box was damaged', 'Customer says the outer box of an earlier order arrived crushed.', 'normal', 'sylvie', 'answered', ${t(-3 * day)}, ${t(-day)})`,
    sql`INSERT INTO ticket_messages (ticket_id, author, body, created_at)
        VALUES (${TICKET}, 'team', 'Sorry about that! We have flagged it with the courier. If anything inside is damaged, reply here and we will replace it.', ${t(-day)})`,
  ])
  return { fx, stock }
}
