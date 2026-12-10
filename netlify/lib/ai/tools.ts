// Sylvie's tools. The model sees each tool's name, description and JSON schema; arguments are
// checked with zod before anything runs. Every order lookup is scoped to the customer: the
// signed-in user's own orders, or (for guests) orders proven with order ID + email in this
// conversation. Someone else's order looks exactly like a missing one.
import { HELP_ARTICLES } from '../../../shared/help.gen.ts'
import { plainText, searchHelp } from '../../../shared/help.ts'
import { loadWishlist } from '../wishlist.ts'
import { createHash } from 'node:crypto'
import { MAX_COMPARE, winners } from '../../../shared/compare.ts'
import { loadCompare } from '../compare.ts'
import type { ReviewSummary } from '../../../shared/review-summary.ts'
import { sizeAdviceFor } from '../size-advice.ts'
import type { NeonQueryFunction } from '@neondatabase/serverless'
import { z } from 'zod'
import type { ChatEvent } from '../../../shared/chat.ts'
import { deliveryDay, estimateDelivery } from '../../../shared/delivery.ts'
import { orderStatus, type OrderTimes } from '../../../shared/orders.ts'
import { canCancel, canExchange, canReturn, FAILED_PAYMENT_REFUND_DAYS, REFUND_DAYS, refundRoute, returnDeadline } from '../../../shared/policy.ts'
import { badges, rank, type Taste } from '../../../shared/recommend.ts'
import type { PersonaData } from '../../../shared/seed/generate.ts'
import { discountPercent, variantLabel } from '../../../shared/shop.ts'
import { exchangeOptions } from '../exchange.ts'
import { newPin, pinHash, RESETS_PER_DAY } from '../reset-ticket.ts'
import { CARD_COLUMNS, CARD_CTES, CARD_JOINS, listingWhere, toCard, WEIGHTED_RATING, type CardRow } from '../catalog-sql.ts'
import type { UserRow } from '../session.ts'
import { confirmAction, proposeAction } from './actions.ts'
import type { ToolCall, ToolSpec } from './client.ts'

export interface ToolContext {
  sql: NeonQueryFunction<false, false>
  user: UserRow | null
  conversation: { id: string; verifiedOrders: string[] }
  /** This customer message's chat_turns id: actions proposed now can only run in a later turn. */
  turnId: number
  ipHash: string
  persona: PersonaData | null
  emit: (e: ChatEvent) => void
  now?: Date
}

type Who = 'all' | 'user' | 'guest'
interface ToolDef<S extends z.ZodType = z.ZodType> {
  name: string
  description: string
  schema: S
  /** 'user': signed-in only; 'guest': only before signing in. */
  who: Who
  run: (args: z.infer<S>, ctx: ToolContext) => Promise<unknown>
}
const tool = <S extends z.ZodType>(d: ToolDef<S>): ToolDef => d as unknown as ToolDef

// ---------- helpers ----------

export const ist = (d: Date | string) =>
  new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`
export const normaliseOrderId = (s: string) => s.trim().toUpperCase().replace(/^SEZ(\d)/, 'SEZ-$1')

export class ToolError extends Error {}

interface OrderRow {
  id: string; user_id: string | null; email: string; payment_method: string; payment_status: string; subtotal: number; delivery_fee: number; total: number
  courier: string; tracking_number: string; placed_at: string; shipped_at: string; out_for_delivery_at: string; delivered_at: string; cancelled_at: string | null
  address: { city?: string; pincode?: string }
}
export const orderTimes = (o: OrderRow): OrderTimes => ({
  placed_at: new Date(o.placed_at), shipped_at: new Date(o.shipped_at), out_for_delivery_at: new Date(o.out_for_delivery_at),
  delivered_at: new Date(o.delivered_at), cancelled_at: o.cancelled_at ? new Date(o.cancelled_at) : null,
})

/** The order, if this customer may see it; otherwise a ToolError that doesn't reveal whether it exists. */
export async function loadOrder(ctx: ToolContext, rawId: string): Promise<OrderRow> {
  const id = normaliseOrderId(rawId)
  const notFound = ctx.user
    ? `No order ${id} on this account. Order IDs look like SEZ-200123.`
    : `I can only open orders verified in this chat. Ask for the order ID and the email used for it, then call verify_order.`
  if (!ctx.user && !ctx.conversation.verifiedOrders.includes(id)) throw new ToolError(notFound)
  await ctx.sql`SELECT settle_returns()`
  const rows = (ctx.user
    ? await ctx.sql`SELECT * FROM orders WHERE id = ${id} AND user_id = ${ctx.user.id}`
    : await ctx.sql`SELECT * FROM orders WHERE id = ${id}`) as OrderRow[]
  if (!rows.length) throw new ToolError(notFound)
  return rows[0]
}

export interface ItemRow { id: string; name: string; variant_label: string; qty: number; unit_price: number; status: string; returnable: boolean; slug: string; variant_id: string }
export const loadItems = async (ctx: ToolContext, orderId: string) =>
  (await ctx.sql`SELECT i.id, i.name, i.variant_label, i.qty, i.unit_price, i.status, c.returnable, p.slug, i.variant_id
    FROM order_items i JOIN products p ON p.id = i.product_id JOIN categories c ON c.id = p.category_id
    WHERE i.order_id = ${orderId} ORDER BY i.id`) as ItemRow[]

const STATUS_WORDS = { placed: 'Placed (not shipped yet)', shipped: 'Shipped', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' }
const ITEM_WORDS: Record<string, string> = {
  active: 'ok', cancelled: 'cancelled', return_requested: 'return requested: pickup pending', returned: 'returned and refunded',
  exchange_requested: 'exchange requested', exchanged: 'exchanged',
}

function wordsForCard(c: CardRow & { why?: string[] }) {
  return {
    product_id: c.id, name: c.name, brand: c.brand, price: rupees(c.price), mrp: c.mrp > c.price ? rupees(c.mrp) : undefined,
    rating: c.review_count ? `${Number(c.rating).toFixed(1)}★ (${c.review_count})` : 'no reviews yet',
    in_stock: c.in_stock, colors: c.colors, link: `/p/${c.slug}`, ...(c.why ? { why: c.why } : {}),
  }
}

const STOP = new Set(['a', 'an', 'the', 'for', 'and', 'or', 'with', 'of', 'in', 'to', 'me', 'my', 'some', 'good', 'best', 'cheap', 'under', 'below', 'above', 'show', 'find', 'want', 'need', 'buy', 'chahiye', 'mujhe', 'koi', 'acha', 'accha', 'wala', 'wali', 'wale', 'achhe', 'achha', 'acche', 'dikhao', 'dikha', 'batao', 'sasta', 'sasti', 'saste'])
/** Search words, roughly singular ("shoes" → "sho", "dresses" → "dress") so ILIKE matches both. */
export function searchWords(q: string): string[] {
  return [...new Set(q.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(es|s)$/, '') : w)))].slice(0, 6)
}

// Words shoppers use for the same kind of product (as stems: searchWords cuts a plural "s"/"es").
const SAME_THING = [
  ['earbud', 'earphon', 'headphon', 'neckband', 'headset', 'tws'],
  ['sho', 'shoe', 'sneaker', 'trainer'],
  ['t-shirt', 'tshirt', 'tee'],
  ['sandal', 'chappal', 'slipper', 'flip-flop'],
  ['trouser', 'pant', 'chino'],
  ['saree', 'sari'],
  ['perfume', 'parfum', 'fragrance', 'scent'],
  ['kurta', 'kurti'],
  ['jean', 'denim'],
  ['watch', 'smartwatch'],
]

/** A search word and the other words that mean the same kind of product. */
export function alternatives(word: string): string[] {
  return SAME_THING.find((g) => g.includes(word)) ?? [word]
}

/**
 * How much a matched word counts when nothing matches every word: a product word (one with
 * other names, like earbuds or shoes) counts double, so "wireless earbuds" prefers earphones over a
 * wireless mouse, and "running shoes for a beginner" prefers running shoes over any shoe.
 */
export function wordWeight(word: string): number {
  return alternatives(word).length > 1 ? 2 : 1
}

const tasteOf = (p: PersonaData | null): Taste | undefined =>
  p ? { brands: p.shopping.favourite_brands, colors: p.shopping.favourite_colors, categories: p.shopping.favourite_categories, budget: p.shopping.usual_budget || undefined } : undefined

// ---------- tools ----------

const CATEGORY_IDS = ['mens', 'womens', 'footwear', 'electronics', 'home', 'beauty', 'sports', 'books'] as const

const searchProducts = tool({
  name: 'search_products',
  who: 'all',
  description:
    'Find products in the store and rank them by value (rating weighted by review count, price vs similar products, discount, popularity, and what this customer likes). ' +
    'Turn the request into filters: put only product words in query (e.g. "running shoes"), and use the other fields for budget, colour and size. Returns up to 6 picks, each with reasons ("why").',
  schema: z.object({
    query: z.string().max(100).optional().describe('Product words, e.g. "hoodie", "bluetooth earbuds", "cookbook"'),
    category: z.enum(CATEGORY_IDS).optional().describe("Store section: mens, womens, footwear, electronics, home, beauty, sports, books"),
    min_price: z.number().int().min(0).optional(),
    max_price: z.number().int().min(0).optional().describe('Budget in rupees'),
    color: z.string().max(30).optional(),
    size: z.string().max(20).optional().describe('Clothing/shoe size, or an option like "128GB"'),
    limit: z.number().int().min(1).max(6).optional(),
  }),
  async run(a, ctx) {
    const base = listingWhere({ category: a.category, min: a.min_price, max: a.max_price, colors: [], sizes: [], inStock: false, sort: 'popular', page: 1 })
    const conds = [base.where]
    const params = [...base.params]
    const p = (v: unknown) => { params.push(v); return `$${params.length}` }
    if (a.color) conds.push(`EXISTS (SELECT 1 FROM variants x WHERE x.product_id = p.id AND NOT x.retired AND lower(x.color) = lower(${p(a.color.trim())}))`)
    if (a.size) conds.push(`EXISTS (SELECT 1 FROM variants x WHERE x.product_id = p.id AND NOT x.retired AND lower(coalesce(x.size, x.option)) = lower(${p(a.size.trim())}))`)
    // One condition per word, matching the word or another word for the same kind of product.
    const words = searchWords(a.query ?? '')
    const wordConds = words.map((w) => `(${alternatives(w).map((alt) => {
      const n = p(`%${alt.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
      return `p.name ILIKE ${n} OR p.brand ILIKE ${n} OR p.type ILIKE ${n} OR array_to_string(p.tags, ' ') ILIKE ${n} OR cat.name ILIKE ${n}`
    }).join(' OR ')})`)
    // Weighted count of the words a product matches (all of them, or the best partial match).
    const hits = wordConds.length ? wordConds.map((c, i) => `(CASE WHEN ${c} THEN ${wordWeight(words[i])} ELSE 0 END)`).join(' + ') : '0'
    const query = (all: boolean) => ctx.sql.query(
      `WITH ${CARD_CTES},
         pm AS (SELECT type, percentile_cont(0.5) WITHIN GROUP (ORDER BY price)::int AS median FROM products WHERE listed GROUP BY type)
       SELECT ${CARD_COLUMNS}, p.sales_count, coalesce(pm.median, p.price) AS peer_median, ${hits} AS hits
       ${CARD_JOINS} JOIN categories cat ON cat.id = p.category_id LEFT JOIN pm ON pm.type = p.type
       WHERE ${[...conds, ...(wordConds.length ? [all ? wordConds.join(' AND ') : `(${hits}) > 0`] : [])].join(' AND ')}
       ORDER BY hits DESC, ${WEIGHTED_RATING} DESC, p.id LIMIT 60`,
      params,
    ) as unknown as Promise<(CardRow & { sales_count: number; peer_median: number; hits: number })[]>
    let rows = await query(true)
    let loose = false
    if (rows.length < 3 && wordConds.length > 1) {
      // Few or no products match every word: add those that match the most of them (weighted).
      const exact = new Set(rows.map((r) => r.id))
      const partial = (await query(false)).filter((r) => !exact.has(r.id))
      const best = Number(partial[0]?.hits)
      rows = [...rows, ...partial.filter((r) => Number(r.hits) === best)]
      loose = exact.size === 0
    }
    if (!rows.length) return { results: [], note: 'Nothing matched. Try fewer filters or other words, or suggest a nearby category.' }

    const taste = tasteOf(ctx.persona)
    const all = rank(rows.map((r) => ({
      ...r, categoryId: r.category_id, reviewCount: r.review_count, salesCount: r.sales_count, inStock: r.in_stock,
      rating: Number(r.rating), peerMedian: Number(r.peer_median),
    })), taste)
    // "Picked for you" may come from further down the list than the top few, so it is always shown.
    const marks = badges(all, taste)
    const limit = a.limit ?? 4
    const ranked = all.filter((r, i) => i < limit || marks.has(r.id)).slice(0, limit + 1)
    ctx.emit({ type: 'products', items: ranked.map((r) => ({ ...toCard(r), why: r.why, badges: marks.get(r.id) ?? [] })) })
    return {
      results: ranked.map((r) => ({ ...wordsForCard(r), ...(marks.has(r.id) ? { badge: marks.get(r.id)!.map((b) => (b === 'best_pick' ? 'Best pick' : 'Picked for you')).join(' + ') } : {}) })),
      ...(loose ? { note: `No product matched every word of "${a.query}", so these are the closest. Say so plainly, then offer these.` } : {}),
      shown_to_customer: 'These appear as product cards under your message, so keep your text short. Lead with the "Best pick" and why; if one is marked "Picked for you", mention it too, saying it suits their taste (without listing their profile).',
    }
  },
})

const getProduct = tool({
  name: 'get_product',
  who: 'all',
  description: "Details of one product: price, variants (colour/size/option) with stock, rating, what reviewers say, how the sizing fits according to reviews (and, for a signed-in customer, which size they should pick), and whether it can be returned. Use before adding to cart, to get the variant_id.",
  schema: z.object({ product: z.string().min(1).max(120).describe('product_id (e.g. P0042) or the slug from a link /p/<slug>') }),
  async run({ product }, ctx) {
    const key = product.trim().replace(/^\/?p\//, '')
    const [rows, variants, fit, summaries] = (await ctx.sql.transaction([
      ctx.sql`SELECT p.id, p.slug, p.name, p.brand, p.type, p.description, p.price, p.mrp, p.option_label, c.name AS category, c.returnable, s.name AS seller,
                (SELECT round(avg(rating)::numeric, 1) FROM reviews WHERE product_id = p.id) AS rating, (SELECT count(*)::int FROM reviews WHERE product_id = p.id) AS reviews
              FROM products p JOIN categories c ON c.id = p.category_id JOIN sellers s ON s.id = p.seller_id
              WHERE (p.id = ${key} OR p.slug = ${key}) AND p.listed`,
      ctx.sql`SELECT v.id, v.color, v.size, v.option, p.price + v.price_delta AS price, v.stock FROM variants v JOIN products p ON p.id = v.product_id
              WHERE (p.id = ${key} OR p.slug = ${key}) AND NOT v.retired ORDER BY v.id`,
      ctx.sql`SELECT r.fit, count(*)::int AS n FROM reviews r JOIN products p ON p.id = r.product_id WHERE (p.id = ${key} OR p.slug = ${key}) AND r.fit IS NOT NULL GROUP BY r.fit`,
      ctx.sql`SELECT s.summary FROM review_summaries s JOIN products p ON p.id = s.product_id WHERE p.id = ${key} OR p.slug = ${key}`,
    ])) as [Record<string, unknown>[], { id: string; color: string | null; size: string | null; option: string | null; price: number; stock: number }[], { fit: string; n: number }[], { summary: ReviewSummary }[]]
    if (!rows.length) throw new ToolError('No product with that id or link is listed. Use search_products to find it.')
    const p = rows[0]
    return {
      product_id: p.id, name: p.name, brand: p.brand, type: p.type, category: p.category, seller: p.seller, link: `/p/${p.slug}`,
      price: rupees(Number(p.price)), mrp: rupees(Number(p.mrp)), rating: p.reviews ? `${p.rating}★ from ${p.reviews} reviews` : 'no reviews yet',
      description: String(p.description).slice(0, 500),
      returnable: p.returnable ? 'yes, within 7 days of delivery' : 'no (Books and Beauty are non-returnable)',
      reviewers_say: summaries[0] ? { overall: summaries[0].summary.line, likes: summaries[0].summary.pros, complaints: summaries[0].summary.cons } : undefined,
      fit_from_reviews: fit.length ? Object.fromEntries(fit.map((f) => [f.fit, f.n])) : undefined,
      size_for_this_customer: ctx.user && variants.some((v) => v.size) ? ((await sizeAdviceFor(ctx.sql, ctx.user.id, String(p.id)))?.reason ?? undefined) : undefined,
      variants: variants.map((v) => ({
        variant_id: v.id, label: variantLabel(v) || 'Standard', price: rupees(Number(v.price)),
        stock: v.stock === 0 ? 'sold out' : v.stock <= 5 ? `only ${v.stock} left` : 'in stock',
      })),
    }
  },
})

const listOrders = tool({
  name: 'list_orders',
  who: 'all',
  description: "The customer's recent orders (newest first) with status, delivery date and courier: enough to say where an order is. Call get_order only to cancel, return, exchange, or for refunds and tracking numbers. Guests only see orders verified in this chat.",
  schema: z.object({}),
  async run(_a, ctx) {
    await ctx.sql`SELECT settle_returns()`
    const rows = (ctx.user
      ? await ctx.sql`SELECT o.*, (SELECT string_agg(name, ', ' ORDER BY id) FROM order_items WHERE order_id = o.id) AS items
          FROM orders o WHERE o.user_id = ${ctx.user.id} ORDER BY o.placed_at DESC LIMIT 10`
      : await ctx.sql`SELECT o.*, (SELECT string_agg(name, ', ' ORDER BY id) FROM order_items WHERE order_id = o.id) AS items
          FROM orders o WHERE o.id = ANY(${ctx.conversation.verifiedOrders}) ORDER BY o.placed_at DESC`) as (OrderRow & { items: string })[]
    if (!rows.length) return { orders: [], note: ctx.user ? 'No orders yet.' : 'No verified orders. Ask for the order ID and email, then call verify_order.' }
    const now = ctx.now ?? new Date()
    return {
      orders: rows.map((o) => {
        const t = orderTimes(o)
        const status = orderStatus(t, now)
        const delivery = status === 'cancelled' ? undefined : status === 'delivered' ? `delivered ${ist(t.delivered_at)}` : `expected ${ist(t.delivered_at)}`
        return { order_id: o.id, placed: ist(o.placed_at), status: STATUS_WORDS[status], delivery, courier: status === 'cancelled' ? undefined : o.courier, total: rupees(o.total), items: o.items }
      }),
    }
  },
})

const getOrder = tool({
  name: 'get_order',
  who: 'all',
  description: 'Full details of one order: status and delivery timeline, courier and tracking, payment, refunds, and for each item whether it can be cancelled, returned or exchanged right now (and why not), with the sizes/colours it can be exchanged for.',
  schema: z.object({ order_id: z.string().min(3).max(30) }),
  async run({ order_id }, ctx) {
    const o = await loadOrder(ctx, order_id)
    const [items, refunds] = await Promise.all([
      loadItems(ctx, o.id),
      ctx.sql`SELECT amount, method, status, reason, created_at FROM refunds WHERE order_id = ${o.id} ORDER BY created_at` as unknown as Promise<{ amount: number; method: string; status: string; reason: string; created_at: string }[]>,
    ])
    const now = ctx.now ?? new Date()
    const t = orderTimes(o)
    const status = orderStatus(t, now)
    const verdict = (v: { ok: true } | { ok: false; reason: string }) => (v.ok ? 'yes' : `no: ${v.reason}`)
    const swappable = items.filter((i) => canExchange(t, i, now).ok).map((i) => i.id)
    const options = await exchangeOptions(ctx.sql, swappable)
    return {
      order_id: o.id, status: STATUS_WORDS[status], placed: ist(t.placed_at),
      timeline: status === 'cancelled' ? { cancelled: ist(t.cancelled_at!) } : {
        shipped: `${ist(t.shipped_at)}${now >= t.shipped_at ? '' : ' (expected)'}`,
        out_for_delivery: `${ist(t.out_for_delivery_at)}${now >= t.out_for_delivery_at ? '' : ' (expected)'}`,
        delivered: `${ist(t.delivered_at)}${now >= t.delivered_at ? '' : ' (expected)'}`,
      },
      courier: o.courier, tracking_number: o.tracking_number, delivery_city: o.address?.city,
      payment: { method: o.payment_method, status: o.payment_status, subtotal: rupees(o.subtotal), delivery_fee: rupees(o.delivery_fee), total: rupees(o.total) },
      return_window_ends: status === 'delivered' ? ist(returnDeadline(t)) : undefined,
      items: items.map((i) => ({
        item_id: i.id, name: i.name, variant: i.variant_label || undefined, qty: i.qty, price: rupees(i.unit_price * i.qty), status: ITEM_WORDS[i.status] ?? i.status,
        can_cancel: verdict(canCancel(t, i, now)), can_return: verdict(canReturn(t, i, now)), link: `/p/${i.slug}`,
        can_exchange: swappable.includes(i.id) ? (options.get(i.id)?.length ? 'yes' : 'no: no other size or colour at this price is in stock') : verdict(canExchange(t, i, now)),
        exchange_options: options.get(i.id)?.map((o) => ({ variant_id: o.variantId, label: o.label })),
      })),
      refunds: refunds.map((r) => ({ amount: rupees(r.amount), to: r.method === 'wallet' ? 'store wallet' : 'original payment method', status: r.status, reason: r.reason, on: ist(r.created_at) })),
      link: ctx.user ? `/orders/${o.id}` : undefined,
    }
  },
})

const verifyOrder = tool({
  name: 'verify_order',
  who: 'guest',
  description: 'For customers who are not signed in: check an order ID together with the email it was placed with. Only after this succeeds can you open or change that order.',
  schema: z.object({ order_id: z.string().min(3).max(30), email: z.string().min(3).max(200) }),
  async run({ order_id, email }, ctx) {
    const [{ fails }] = (await ctx.sql`SELECT count(*)::int AS fails FROM identity_checks WHERE ip_hash = ${ctx.ipHash} AND NOT ok AND created_at > now() - interval '1 hour'`) as { fails: number }[]
    if (fails >= 5) throw new ToolError('Too many failed checks from this connection. Ask them to try again in an hour, or sign in to see their orders.')
    const id = normaliseOrderId(order_id)
    const rows = (await ctx.sql`SELECT id FROM orders WHERE id = ${id} AND lower(email) = lower(${email.trim()})`) as { id: string }[]
    await ctx.sql`INSERT INTO identity_checks (ip_hash, ok) VALUES (${ctx.ipHash}, ${rows.length > 0})`
    if (!rows.length) throw new ToolError("That order ID and email don't match any order. Ask them to check both (the email is the one on the account that placed it).")
    if (!ctx.conversation.verifiedOrders.includes(id)) {
      ctx.conversation.verifiedOrders.push(id)
      await ctx.sql`UPDATE conversations SET verified_orders = array_append(verified_orders, ${id}) WHERE id = ${ctx.conversation.id} AND NOT (${id} = ANY(verified_orders))`
    }
    return { verified: id, next: 'Now call get_order for it.' }
  },
})

const cancelItems = tool({
  name: 'cancel_items',
  who: 'all',
  description: 'Propose cancelling a whole order (leave item_ids out) or some items, before it ships. This does NOT cancel yet: it returns an action_id and a summary to read to the customer. Only after they say yes in their next message, call confirm_action.',
  schema: z.object({
    order_id: z.string().min(3).max(30),
    item_ids: z.array(z.string().max(40)).max(20).optional().describe('item_id values from get_order; leave out to cancel everything still active'),
    reason: z.string().max(200).optional(),
  }),
  async run(a, ctx) {
    const o = await loadOrder(ctx, a.order_id)
    const items = await loadItems(ctx, o.id)
    const now = ctx.now ?? new Date()
    const chosen = a.item_ids?.length ? items.filter((i) => a.item_ids!.includes(i.id)) : items.filter((i) => i.status === 'active')
    if (!chosen.length) throw new ToolError(a.item_ids?.length ? 'None of those item_ids are in this order. Use the item_id values from get_order.' : 'Nothing left to cancel in this order.')
    for (const i of chosen) {
      const v = canCancel(orderTimes(o), i, now)
      if (!v.ok) throw new ToolError(`${i.name} can't be cancelled: ${v.reason}`)
    }
    const all = chosen.length === items.filter((i) => i.status === 'active').length
    const amount = chosen.reduce((s, i) => s + i.unit_price * i.qty, 0) + (all ? o.delivery_fee : 0)
    const route = refundRoute(o.payment_method, false)
    const money = route === 'none' ? 'Nothing was charged (cash on delivery), so there is nothing to refund.' : `${rupees(amount)} will be refunded to the original payment method in ${REFUND_DAYS} working days.`
    const summary = `Cancel ${all ? `the whole order ${o.id}` : chosen.map((i) => i.name).join(', ') + ` from ${o.id}`}. ${money}`
    return proposeAction(ctx, 'cancel_items', { order_id: o.id, item_ids: all ? null : chosen.map((i) => i.id), reason: a.reason ?? null }, summary)
  },
})

const returnItem = tool({
  name: 'return_item',
  who: 'all',
  description: 'Propose returning one delivered item (within 7 days; not Books or Beauty). This does NOT start the return yet: it returns an action_id and a summary. Only after the customer says yes in their next message, call confirm_action.',
  schema: z.object({ order_id: z.string().min(3).max(30), item_id: z.string().max(40), reason: z.string().min(2).max(200).describe("The customer's reason, e.g. 'size too small'") }),
  async run(a, ctx) {
    const o = await loadOrder(ctx, a.order_id)
    const item = (await loadItems(ctx, o.id)).find((i) => i.id === a.item_id)
    if (!item) throw new ToolError('That item_id is not in this order. Use the item_id values from get_order.')
    const v = canReturn(orderTimes(o), item, ctx.now ?? new Date())
    if (!v.ok) throw new ToolError(`${item.name} can't be returned: ${v.reason}`)
    const route = refundRoute(o.payment_method, true)
    const summary = `Return ${item.name}${item.variant_label ? ` (${item.variant_label})` : ''} from ${o.id} because "${a.reason}". The courier picks it up, then ${rupees(item.unit_price * item.qty)} goes ${route === 'wallet' ? 'to your ShopEazyyy wallet' : 'back to your original payment method'}.`
    return proposeAction(ctx, 'return_item', { order_id: o.id, item_id: item.id, reason: a.reason }, summary)
  },
})

const exchangeItem = tool({
  name: 'exchange_item',
  who: 'all',
  description: 'Propose exchanging one delivered item for another size or colour of the same product at the same price (same rules as returns: 7 days, not Books or Beauty). Use a variant_id from exchange_options in get_order. This does NOT start it yet: it returns an action_id and a summary. Only after the customer says yes in their next message, call confirm_action.',
  schema: z.object({ order_id: z.string().min(3).max(30), item_id: z.string().max(40), variant_id: z.string().min(1).max(60), reason: z.string().min(2).max(200).describe("The customer's reason, e.g. 'too small'") }),
  async run(a, ctx) {
    const o = await loadOrder(ctx, a.order_id)
    const item = (await loadItems(ctx, o.id)).find((i) => i.id === a.item_id)
    if (!item) throw new ToolError('That item_id is not in this order. Use the item_id values from get_order.')
    const v = canExchange(orderTimes(o), item, ctx.now ?? new Date())
    if (!v.ok) throw new ToolError(`${item.name} can't be exchanged: ${v.reason}`)
    const option = (await exchangeOptions(ctx.sql, [item.id])).get(item.id)?.find((x) => x.variantId === a.variant_id)
    if (!option) throw new ToolError('That variant_id is not one of the exchange_options for this item. Call get_order and use one of them.')
    const summary = `Exchange ${item.name}${item.variant_label ? ` (${item.variant_label})` : ''} from ${o.id} for ${option.label}, because "${a.reason}". Same price, nothing to pay: the courier brings the new one and collects the old one.`
    return proposeAction(ctx, 'exchange_item', { order_id: o.id, item_id: item.id, variant_id: option.variantId, reason: a.reason }, summary)
  },
})

const addToCart = tool({
  name: 'add_to_cart',
  who: 'user',
  description: "Propose adding a product variant to the signed-in customer's cart (never checks out or pays). Get variant_id from get_product. Returns an action_id; call confirm_action after they say yes.",
  schema: z.object({ variant_id: z.string().min(1).max(60), qty: z.number().int().min(1).max(10).optional() }),
  async run({ variant_id, qty = 1 }, ctx) {
    const rows = (await ctx.sql`SELECT v.id, v.color, v.size, v.option, v.stock, p.name, p.price + v.price_delta AS price FROM variants v JOIN products p ON p.id = v.product_id
      WHERE v.id = ${variant_id} AND p.listed AND NOT v.retired`) as { id: string; color: string | null; size: string | null; option: string | null; stock: number; name: string; price: number }[]
    if (!rows.length) throw new ToolError('No such variant. Call get_product and use one of its variant_id values.')
    const v = rows[0]
    if (v.stock < 1) throw new ToolError(`${v.name} (${variantLabel(v)}) is sold out. Suggest another variant or a similar product.`)
    const label = variantLabel(v)
    return proposeAction(ctx, 'add_to_cart', { variant_id: v.id, qty: Math.min(qty, v.stock) },
      `Add ${Math.min(qty, v.stock)} × ${v.name}${label ? ` (${label})` : ''} at ${rupees(Number(v.price))} each to your cart.`)
  },
})

const searchHelpTool = tool({
  name: 'search_help',
  who: 'all',
  description: 'Search the Help Center articles (returns, exchanges, refunds, failed payments, delivery, cancelling, paying and the wallet, accounts and passwords, selling, Sylvie, voice calls, privacy, wishlist). Answer from the article text in your own words; the customer sees a link to it under your reply.',
  schema: z.object({ query: z.string().min(2).max(200).describe("The customer's question in a few words") }),
  async run({ query }, ctx) {
    const hits = searchHelp(query, HELP_ARTICLES, 2)
    if (!hits.length) return { articles: [], note: 'No help article matches. Use the store policies you know, or offer a ticket.' }
    ctx.emit({ type: 'help', articles: hits.map((h) => ({ slug: h.article.slug, title: h.article.title })) })
    return { articles: hits.map((h) => ({ title: h.article.title, link: `/help/${h.article.slug}`, text: plainText(h.article.body) })) }
  },
})

const getWishlist = tool({
  name: 'get_wishlist',
  who: 'user',
  description: "The signed-in customer's wishlist (saved products): price now and when saved, and whether it's in stock.",
  schema: z.object({}),
  async run(_a, ctx) {
    const items = await loadWishlist(ctx.sql, ctx.user!.id)
    if (!items.length) return { wishlist: [], note: 'Nothing saved yet. They can tap the heart on a product, or you can save one with add_to_wishlist.' }
    return {
      wishlist: items.slice(0, 20).map((w) => ({
        product_id: w.id, name: w.name, link: `/p/${w.slug}`, price: rupees(w.price),
        price_when_saved: w.priceAtAdd !== w.price ? rupees(w.priceAtAdd) : undefined, in_stock: w.inStock,
      })),
      total: items.length,
    }
  },
})

const addToWishlistTool = tool({
  name: 'add_to_wishlist',
  who: 'user',
  description: "Propose saving a product to the signed-in customer's wishlist, e.g. when it's sold out or they want to think about it; the bell then tells them if it comes back in stock or gets cheaper. Use product_id from search_products or get_product. Returns an action_id; call confirm_action after they say yes.",
  schema: z.object({ product_id: z.string().min(1).max(120) }),
  async run({ product_id }, ctx) {
    const rows = (await ctx.sql`SELECT id, name, price FROM products WHERE (id = ${product_id} OR slug = ${product_id}) AND listed`) as { id: string; name: string; price: number }[]
    if (!rows.length) throw new ToolError('No such product. Use a product_id from search_products or get_product.')
    const p = rows[0]
    const [had] = await ctx.sql`SELECT 1 FROM wishlist WHERE user_id = ${ctx.user!.id} AND product_id = ${p.id}`
    if (had) return { already_saved: p.name }
    return proposeAction(ctx, 'add_to_wishlist', { product_id: p.id }, `Save ${p.name} (${rupees(p.price)} now) to your wishlist. We'll tell you in the bell if it comes back in stock or gets cheaper.`)
  },
})

const createTicket = tool({
  name: 'create_ticket',
  who: 'all',
  description: 'Propose handing the issue to a human (a support ticket the team answers in the customer\'s "My tickets"). Use when they ask for a person, when a policy blocks something they feel is unfair, or when you cannot solve it. Write a summary the team can act on without reading the chat. Returns an action_id; call confirm_action after they say yes.',
  schema: z.object({
    subject: z.string().min(3).max(120),
    summary: z.string().min(10).max(1500),
    order_id: z.string().max(30).optional(),
    priority: z.enum(['normal', 'high']).optional().describe('high if the customer is upset or money is stuck'),
  }),
  async run(a, ctx) {
    if (!ctx.user && !ctx.conversation.verifiedOrders.length) throw new ToolError('Guests need to sign in, or verify an order (order ID + email), so the team knows who to answer.')
    const orderId = a.order_id ? (await loadOrder(ctx, a.order_id)).id : null
    return proposeAction(ctx, 'create_ticket', { subject: a.subject, summary: a.summary, order_id: orderId, priority: a.priority ?? 'normal' },
      `Raise a support ticket "${a.subject}"${orderId ? ` about ${orderId}` : ''} for our team to answer.`)
  },
})

const paymentIssues = tool({
  name: 'payment_issues',
  who: 'user',
  description: 'Recent failed payments of the signed-in customer: declined payments (nothing charged) and payments that failed after money left their account (auto-refunded).',
  schema: z.object({}),
  async run(_a, ctx) {
    const rows = (await ctx.sql`SELECT method, amount, status, refund_status, created_at FROM payment_attempts
      WHERE user_id = ${ctx.user!.id} AND status <> 'success' ORDER BY created_at DESC LIMIT 5`) as { method: string; amount: number; status: string; refund_status: string | null; created_at: string }[]
    if (!rows.length) return { failed_payments: [], note: 'No failed payments.' }
    return {
      failed_payments: rows.map((r) => ({
        when: ist(r.created_at), method: r.method, amount: rupees(r.amount),
        what_happened: r.status === 'declined' ? 'Declined by the bank: no money was taken.' : `Failed after the money was deducted: an automatic refund was started; it reaches the account in ${FAILED_PAYMENT_REFUND_DAYS} working days.`,
      })),
    }
  },
})

const listTickets = tool({
  name: 'list_tickets',
  who: 'all',
  description: "The customer's support tickets, their status and the team's latest reply. Signed-in customers can read and answer them at /tickets.",
  schema: z.object({}),
  async run(_a, ctx) {
    const rows = (ctx.user
      ? await ctx.sql`SELECT t.id, t.subject, t.status, t.created_at, r.body AS reply, r.created_at AS replied_at FROM tickets t
          LEFT JOIN LATERAL (SELECT body, created_at FROM ticket_messages m WHERE m.ticket_id = t.id AND m.author = 'team' ORDER BY m.created_at DESC LIMIT 1) r ON true
          WHERE t.user_id = ${ctx.user.id} ORDER BY t.updated_at DESC LIMIT 10`
      : await ctx.sql`SELECT t.id, t.subject, t.status, t.created_at, r.body AS reply, r.created_at AS replied_at FROM tickets t
          LEFT JOIN LATERAL (SELECT body, created_at FROM ticket_messages m WHERE m.ticket_id = t.id AND m.author = 'team' ORDER BY m.created_at DESC LIMIT 1) r ON true
          WHERE t.order_id = ANY(${ctx.conversation.verifiedOrders}) ORDER BY t.updated_at DESC LIMIT 10`) as
      { id: string; subject: string; status: string; created_at: string; reply: string | null; replied_at: string | null }[]
    return {
      tickets: rows.map((t) => ({
        ticket_id: t.id, subject: t.subject, status: t.status, opened: ist(t.created_at),
        ...(t.reply ? { team_reply: t.reply.slice(0, 600), replied: ist(t.replied_at!) } : { team_reply: 'none yet' }),
        ...(ctx.user ? { link: `/tickets/${t.id}` } : {}),
      })),
    }
  },
})

const requestPasswordReset = tool({
  name: 'request_password_reset',
  who: 'guest',
  description: "For someone who is not signed in and has forgotten their password. Ask for their username and the email on the account, then call this: it opens a ticket for the team, who check the details and post a temporary password on it. The ticket number and a private PIN appear on the customer's screen (you never see the PIN). Don't say whether the account exists.",
  schema: z.object({ username: z.string().trim().min(2).max(40), email: z.string().trim().toLowerCase().min(3).max(200) }),
  async run({ username, email }, ctx) {
    const [{ n }] = (await ctx.sql`SELECT count(*)::int AS n FROM tickets WHERE kind = 'password_reset' AND ip_hash = ${ctx.ipHash} AND created_at > now() - interval '1 day'`) as { n: number }[]
    if (n >= RESETS_PER_DAY) throw new ToolError('This visitor already opened several password-reset tickets today. Ask them to wait for the team to answer those (or to try again tomorrow).')
    const [{ id }] = (await ctx.sql`SELECT 'T-' || nextval('ticket_number_seq') AS id`) as { id: string }[]
    const pin = newPin()
    await ctx.sql`INSERT INTO tickets (id, conversation_id, subject, summary, priority, source, kind, pin_hash, reset_username, reset_email, ip_hash)
      VALUES (${id}, ${ctx.conversation.id}, ${`Forgotten password: ${username}`},
              ${'Visitor cannot sign in and asked for a password reset. Check that the username and email match an account, then set a temporary password.'},
              'normal', 'sylvie', 'password_reset', ${pinHash(id, pin)}, ${username}, ${email}, ${ctx.ipHash})`
    ctx.emit({ type: 'reset_ticket', id, pin })
    return {
      ticket_id: id,
      pin: "Shown on the customer's screen only. Never write or guess a PIN; tell them to note down the one on their screen.",
      next: 'Our team checks the details (usually within a day) and posts a temporary password on the ticket. The customer opens it at /tickets/lookup with the ticket number and PIN, signs in, and changes the password under Account.',
    }
  },
})

const deliveryEstimate = tool({
  name: 'delivery_estimate',
  who: 'all',
  description: 'When an order would usually arrive at a PIN code, if placed now (couriers skip Sundays; after 2 pm it ships next day). Demo orders on this site actually arrive in about 10 minutes: mention that too.',
  schema: z.object({ pincode: z.string().max(10).describe('6-digit Indian PIN code') }),
  async run({ pincode }) {
    const e = estimateDelivery(pincode)
    if (!e) throw new ToolError('That is not a valid PIN code: it has 6 digits and does not start with 0.')
    return {
      usually_by: deliveryDay(e.by), working_days: e.days, area: e.city ?? (e.zone === 'remote' ? 'remote area' : 'standard area'),
      free_delivery: 'on orders of ₹499 or more, otherwise ₹49', demo_note: 'Orders in this demo arrive in about 10 minutes.',
    }
  },
})

const compareProducts = tool({
  name: 'compare_products',
  who: 'all',
  description: 'Compare 2 to 4 products side by side: price, discount, rating, number of reviews, what reviewers like and dislike, fit, stock and returns. The customer also sees the comparison as a table. Use when they ask which of a few products to pick, or to compare them.',
  schema: z.object({ products: z.array(z.string().min(1).max(120)).min(2).max(MAX_COMPARE).describe('product_id (e.g. P0042) or slug of each product') }),
  async run({ products }, ctx) {
    const items = await loadCompare(ctx.sql, products.map((k) => k.trim().replace(/^\/?p\//, '')))
    if (items.length < 2) throw new ToolError('Fewer than 2 of those products are listed. Use search_products to find them, then compare by product_id.')
    ctx.emit({ type: 'compare', items })
    const w = winners(items)
    return {
      shown_to_customer: 'as a table; summarise the differences in a sentence or two and give your pick, without repeating every number',
      products: items.map((i) => ({
        product_id: i.id, name: i.name, link: `/p/${i.slug}`, price: rupees(i.price), off: i.mrp > i.price ? `${discountPercent(i.price, i.mrp)}% off` : undefined,
        rating: i.reviewCount ? `${i.rating}★ from ${i.reviewCount} reviews` : 'no reviews yet', in_stock: i.inStock, returnable: i.returnable,
        fit: i.fit ?? undefined, reviewers_like: i.says?.pros, reviewers_dislike: i.says?.cons,
      })),
      cheapest: w.price, best_rated: w.rating, most_reviewed: w.reviews,
    }
  },
})

const confirm = tool({
  name: 'confirm_action',
  who: 'all',
  description: 'Carry out an action you proposed earlier (cancel, return, add to cart, ticket), ONLY after the customer clearly said yes to it in their latest message. Never call it in the same reply where you proposed the action.',
  schema: z.object({ action_id: z.string().min(1).max(40) }),
  run: ({ action_id }, ctx) => confirmAction(ctx, action_id),
})

export const TOOLS: ToolDef[] = [searchProducts, getProduct, listOrders, getOrder, verifyOrder, cancelItems, returnItem, exchangeItem, requestPasswordReset, addToCart, searchHelpTool, getWishlist, addToWishlistTool, createTicket, paymentIssues, listTickets, deliveryEstimate, compareProducts, confirm]

const allowed = (t: ToolDef, ctx: Pick<ToolContext, 'user'>) => t.who === 'all' || (t.who === 'user') === Boolean(ctx.user)

/** JSON schema the providers accept: no $schema or additionalProperties keys. */
function jsonSchema(s: z.ZodType): Record<string, unknown> {
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(strip)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => k !== '$schema' && k !== 'additionalProperties').map(([k, x]) => [k, strip(x)]))
    return v
  }
  return strip(z.toJSONSchema(s, { io: 'input' })) as Record<string, unknown>
}

export function toolSpecs(ctx: Pick<ToolContext, 'user'>): ToolSpec[] {
  return TOOLS.filter((t) => allowed(t, ctx)).map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: jsonSchema(t.schema) } }))
}

/** Runs one tool call; always returns a JSON string, with problems as {"error": "..."} for the model to read. */
export async function runTool(ctx: ToolContext, call: ToolCall): Promise<string> {
  const t = TOOLS.find((x) => x.name === call.function.name)
  if (!t || !allowed(t, ctx)) return JSON.stringify({ error: `No tool called ${call.function.name} is available here.` })
  let raw: unknown
  try {
    raw = call.function.arguments.trim() ? JSON.parse(call.function.arguments) : {}
  } catch {
    return JSON.stringify({ error: 'Arguments were not valid JSON. Try again.' })
  }
  const args = t.schema.safeParse(raw)
  if (!args.success) return JSON.stringify({ error: `Invalid arguments: ${args.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}` })
  try {
    return JSON.stringify(await t.run(args.data, ctx))
  } catch (err) {
    if (err instanceof ToolError) return JSON.stringify({ error: err.message })
    console.error(`tool ${t.name} failed`, err)
    return JSON.stringify({ error: 'That lookup failed on our side. Apologise and offer to try again or raise a ticket.' })
  }
}

export const hashIp = (ip: string) => createHash('sha256').update(`sylvie:${ip}`).digest('hex').slice(0, 32)
