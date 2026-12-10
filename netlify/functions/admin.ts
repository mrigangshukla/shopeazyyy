// /api/admin/*: the store admin's API. Everything except login needs an admin session.
//   POST login {password} · POST logout · GET me
//   GET  overview                      last 24 h: replies per provider, fallbacks, failures, open tickets
//   GET  turns?outcome&provider&before  the call log, newest first (50 a page)
//   GET  conversations/:id             replay: messages with tool calls, each turn's attempts, actions
//   GET|PUT settings                   AI switches: force a provider, simulate providers out of quota
//   GET  tickets?status · GET tickets/:id · POST tickets/:id/reply {body, close}
//   GET  customers?q · GET customers/:id
//   POST orders/:id/advance            move an order to its next step now
//   POST restock {productId?}          stock back to base stock (one product, or everything)
// Customer emails are always masked.
import type { Config } from '@netlify/functions'
import { z } from 'zod'
import { advanceTimes, maskEmail } from '../../shared/admin.ts'
import { orderStatus } from '../../shared/orders.ts'
import { adminCookie, adminSignIn, adminSignOut, clearAdminCookie, requireAdmin } from '../lib/admin-session.ts'
import { PROVIDERS, type ProviderId } from '../lib/ai/providers.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, isSecure, json } from '../lib/http.ts'

export const config: Config = { path: ['/api/admin', '/api/admin/*'] }

const providerId = z.enum(PROVIDERS.map((p) => p.id) as [ProviderId, ...ProviderId[]])
const settingsBody = z.object({ force: providerId.nullable(), simulateDown: z.array(providerId).max(PROVIDERS.length) })
const replyBody = z.object({ body: z.string().trim().min(1).max(2000), close: z.boolean().optional() })

interface OrderTimesRow { placed_at: string; shipped_at: string; out_for_delivery_at: string; delivered_at: string; cancelled_at: string | null }
const toTimes = (o: OrderTimesRow) => ({
  placed_at: new Date(o.placed_at), shipped_at: new Date(o.shipped_at), out_for_delivery_at: new Date(o.out_for_delivery_at),
  delivered_at: new Date(o.delivered_at), cancelled_at: o.cancelled_at ? new Date(o.cancelled_at) : null,
})

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const url = new URL(req.url)
    const path = url.pathname.replace(/^\/api\/admin\/?/, '')
    const q = (k: string) => url.searchParams.get(k) ?? ''
    const sql = db()
    const route = (method: string, pattern: RegExp) => (req.method === method ? path.match(pattern) : null)

    if (route('POST', /^login$/)) {
      const { password } = await body(req, z.object({ password: z.string().max(200) }))
      const token = await adminSignIn(req, password)
      return json({ ok: true }, 200, { 'set-cookie': adminCookie(token, isSecure(req)) })
    }
    if (route('POST', /^logout$/)) {
      await adminSignOut(req)
      return json({ ok: true }, 200, { 'set-cookie': clearAdminCookie(isSecure(req)) })
    }
    await requireAdmin(req)
    let m: RegExpMatchArray | null

    if (route('GET', /^me$/)) return json({ admin: true })

    if (route('GET', /^overview$/)) {
      const [byProvider, totals, tickets] = (await sql.transaction([
        sql`SELECT coalesce(provider, 'none') AS provider, count(*)::int AS replies FROM chat_turns WHERE created_at > now() - interval '24 hours' GROUP BY 1 ORDER BY 2 DESC`,
        sql`SELECT count(*)::int AS turns, count(*) FILTER (WHERE fallback_reason IS NOT NULL)::int AS fallbacks,
            count(*) FILTER (WHERE outcome IN ('all_failed', 'error'))::int AS failures,
            coalesce(round(avg(latency_ms) FILTER (WHERE outcome = 'ok')), 0)::int AS avg_ms,
            count(DISTINCT conversation_id)::int AS conversations
            FROM chat_turns WHERE created_at > now() - interval '24 hours'`,
        sql`SELECT status, count(*)::int AS n FROM tickets GROUP BY status`,
      ])) as [{ provider: string; replies: number }[], { turns: number; fallbacks: number; failures: number; avg_ms: number; conversations: number }[], { status: string; n: number }[]]
      return json({ byProvider, ...totals[0], tickets: Object.fromEntries(tickets.map((t) => [t.status, t.n])) })
    }

    if (route('GET', /^turns$/)) {
      const before = Number(q('before')) || null
      const rows = (await sql`SELECT t.id, t.created_at, t.conversation_id, t.channel, t.provider, t.model, t.fallback_reason, t.tools, t.latency_ms, t.outcome, t.attempts,
          u.username, (SELECT m.content FROM messages m WHERE m.conversation_id = t.conversation_id AND m.role = 'customer' AND m.created_at <= t.created_at ORDER BY m.id DESC LIMIT 1) AS asked
        FROM chat_turns t JOIN conversations c ON c.id = t.conversation_id LEFT JOIN users u ON u.id = c.user_id
        WHERE (${before}::bigint IS NULL OR t.id < ${before}) AND (${q('outcome')} = '' OR t.outcome = ${q('outcome')})
          AND (${q('provider')} = '' OR t.provider = ${q('provider')} OR (${q('provider')} = 'fallback' AND t.fallback_reason IS NOT NULL))
        ORDER BY t.id DESC LIMIT 50`) as Record<string, unknown>[]
      return json({ turns: rows.map((r) => ({ ...r, id: Number(r.id), asked: String(r.asked ?? '').slice(0, 160) })) })
    }

    if ((m = route('GET', /^conversations\/([\w-]+)$/))) {
      const [convs, messages, turns, actions] = (await sql.transaction([
        sql`SELECT c.id, c.channel, c.topic, c.summary, c.started_at, c.updated_at, c.verified_orders, u.id AS user_id, u.username, u.email
            FROM conversations c LEFT JOIN users u ON u.id = c.user_id WHERE c.id = ${m[1]}`,
        sql`SELECT id, role, content, tool_calls, tool_call_id, provider, model, turn_id, created_at FROM messages WHERE conversation_id = ${m[1]} ORDER BY id`,
        sql`SELECT id, created_at, provider, model, fallback_reason, tools, latency_ms, outcome, attempts FROM chat_turns WHERE conversation_id = ${m[1]} ORDER BY id`,
        sql`SELECT id, turn_id, kind, summary, status, result, created_at, decided_at FROM agent_actions WHERE conversation_id = ${m[1]} ORDER BY created_at`,
      ])) as [Record<string, unknown>[], Record<string, unknown>[], Record<string, unknown>[], Record<string, unknown>[]]
      if (!convs.length) throw new HttpError(404, 'No such conversation')
      const { email, ...c } = convs[0]
      return json({
        conversation: { ...c, email: email ? maskEmail(String(email)) : null },
        messages: messages.map((x) => ({ ...x, id: Number(x.id), turn_id: x.turn_id === null ? null : Number(x.turn_id) })),
        turns: turns.map((x) => ({ ...x, id: Number(x.id) })),
        actions: actions.map((x) => ({ ...x, turn_id: Number(x.turn_id) })),
      })
    }

    if (route('GET', /^settings$/) || route('PUT', /^settings$/)) {
      if (req.method === 'PUT') {
        const s = await body(req, settingsBody)
        await sql`INSERT INTO settings (key, value, updated_at) VALUES ('ai', ${JSON.stringify(s)}::jsonb, now())
          ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`
      }
      const rows = (await sql`SELECT value, updated_at FROM settings WHERE key = 'ai'`) as { value: unknown; updated_at: string }[]
      return json({
        ai: rows[0]?.value ?? { force: null, simulateDown: [] }, updatedAt: rows[0]?.updated_at ?? null,
        providers: PROVIDERS.map((p) => ({ id: p.id, label: p.label, models: p.models, hasKey: Boolean(process.env[p.keyEnv]) })),
      })
    }

    if (route('GET', /^tickets$/)) {
      const status = q('status') || 'open'
      const rows = (await sql`SELECT t.id, t.subject, t.status, t.priority, t.source, t.order_id, t.created_at, t.updated_at, u.username,
          (SELECT author FROM ticket_messages WHERE ticket_id = t.id ORDER BY id DESC LIMIT 1) AS last_from
        FROM tickets t LEFT JOIN users u ON u.id = t.user_id
        WHERE ${status} = 'all' OR t.status = ${status}
        ORDER BY (t.priority = 'high') DESC, t.updated_at DESC LIMIT 100`) as Record<string, unknown>[]
      return json({ tickets: rows })
    }

    if ((m = route('GET', /^tickets\/([\w-]+)$/))) {
      const [tickets, messages] = (await sql.transaction([
        sql`SELECT t.*, u.username, u.email FROM tickets t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ${m[1]}`,
        sql`SELECT id, author, body, created_at FROM ticket_messages WHERE ticket_id = ${m[1]} ORDER BY id`,
      ])) as [Record<string, unknown>[], Record<string, unknown>[]]
      if (!tickets.length) throw new HttpError(404, 'No such ticket')
      const { email, ...t } = tickets[0]
      return json({ ticket: { ...t, email: email ? maskEmail(String(email)) : null }, messages: messages.map((x) => ({ ...x, id: Number(x.id) })) })
    }

    if ((m = route('POST', /^tickets\/([\w-]+)\/reply$/))) {
      const b = await body(req, replyBody)
      const done = await sql.transaction([
        sql`INSERT INTO ticket_messages (ticket_id, author, body) SELECT id, 'team', ${b.body} FROM tickets WHERE id = ${m[1]} RETURNING id`,
        sql`UPDATE tickets SET status = ${b.close ? 'closed' : 'answered'}, updated_at = now() WHERE id = ${m[1]} RETURNING id`,
      ])
      if (!(done[1] as unknown[]).length) throw new HttpError(404, 'No such ticket')
      return json({ ok: true })
    }

    if (route('GET', /^customers$/)) {
      const like = `%${q('q').replace(/[\\%_]/g, (c) => `\\${c}`)}%`
      const rows = (await sql`SELECT u.id, u.username, u.name, u.email, u.is_demo, u.created_at,
          (SELECT count(*)::int FROM orders o WHERE o.user_id = u.id) AS orders,
          (SELECT max(updated_at) FROM conversations c WHERE c.user_id = u.id) AS last_chat
        FROM users u WHERE ${q('q')} = '' OR u.username ILIKE ${like} OR u.name ILIKE ${like} OR u.id = ${q('q')}
        ORDER BY u.is_demo DESC, last_chat DESC NULLS LAST, u.created_at DESC LIMIT 50`) as (Record<string, unknown> & { email: string })[]
      return json({ customers: rows.map(({ email, ...u }) => ({ ...u, email: maskEmail(email) })) })
    }

    if ((m = route('GET', /^customers\/([\w-]+)$/))) {
      const [users, personas, orders, tickets, convs] = (await sql.transaction([
        sql`SELECT id, username, name, email, is_demo, wallet_balance, persona_learning, created_at FROM users WHERE id = ${m[1]}`,
        sql`SELECT data, updated_at FROM personas WHERE user_id = ${m[1]}`,
        sql`SELECT id, total, payment_method, placed_at, shipped_at, out_for_delivery_at, delivered_at, cancelled_at FROM orders WHERE user_id = ${m[1]} ORDER BY placed_at DESC LIMIT 30`,
        sql`SELECT id, subject, status, priority, updated_at FROM tickets WHERE user_id = ${m[1]} ORDER BY updated_at DESC LIMIT 30`,
        sql`SELECT id, channel, coalesce(summary, topic) AS summary, started_at, updated_at FROM conversations WHERE user_id = ${m[1]} ORDER BY started_at DESC LIMIT 30`,
      ])) as [(Record<string, unknown> & { email: string })[], Record<string, unknown>[], (OrderTimesRow & Record<string, unknown>)[], Record<string, unknown>[], Record<string, unknown>[]]
      if (!users.length) throw new HttpError(404, 'No such customer')
      const { email, ...u } = users[0]
      const now = new Date()
      return json({
        customer: { ...u, email: maskEmail(email) },
        persona: personas[0] ?? null,
        orders: orders.map((o) => ({ id: o.id, total: o.total, paymentMethod: o.payment_method, placedAt: o.placed_at, status: orderStatus(toTimes(o), now) })),
        tickets, conversations: convs,
      })
    }

    if ((m = route('POST', /^orders\/([\w-]+)\/advance$/))) {
      const rows = (await sql`SELECT placed_at, shipped_at, out_for_delivery_at, delivered_at, cancelled_at FROM orders WHERE id = ${m[1]}`) as OrderTimesRow[]
      if (!rows.length) throw new HttpError(404, 'No such order')
      const now = new Date()
      const next = advanceTimes(toTimes(rows[0]), now)
      if (!next) throw new HttpError(409, 'This order is already delivered or cancelled.')
      await sql`UPDATE orders SET shipped_at = ${next.shipped_at.toISOString()}, out_for_delivery_at = ${next.out_for_delivery_at.toISOString()},
        delivered_at = ${next.delivered_at.toISOString()} WHERE id = ${m[1]}`
      return json({ status: orderStatus({ ...toTimes(rows[0]), ...next }, now) })
    }

    if (route('POST', /^restock$/)) {
      const { productId } = await body(req, z.object({ productId: z.string().max(40).optional() }))
      const rows = productId
        ? await sql`UPDATE variants SET stock = base_stock WHERE product_id = ${productId} AND stock < base_stock RETURNING id`
        : await sql`UPDATE variants SET stock = base_stock WHERE stock < base_stock RETURNING id`
      return json({ restocked: rows.length })
    }

    throw new HttpError(404, 'Not found')
  })
