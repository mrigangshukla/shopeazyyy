// /api/tickets/*: the signed-in customer's support tickets.
//   GET  /api/tickets                 -> {tickets}
//   GET  /api/tickets/:id             -> {ticket}  (with its messages)
//   POST /api/tickets/:id/messages    -> {ticket}  add a message (reopens a closed ticket)
//   POST /api/tickets/:id/close       -> {ticket}
//   POST /api/tickets/lookup {id, pin} -> {ticket}  no sign-in: a password-reset ticket, opened with its PIN
import type { Config } from '@netlify/functions'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, json } from '../lib/http.ts'
import { pinHash, WRONG_PINS_PER_HOUR } from '../lib/reset-ticket.ts'
import { requireUser } from '../lib/session.ts'

export const config: Config = { path: ['/api/tickets', '/api/tickets/*'] }

/** Enough for a real conversation with the team; stops a script filling the table. */
const MAX_MESSAGES = 50

const messageSchema = z.object({ body: z.string().trim().min(1, 'Write a message first.').max(2000, 'Keep it under 2,000 characters.') })

interface TicketRow {
  id: string; subject: string; summary: string; status: string; priority: string; order_id: string | null; conversation_id: string | null
  created_at: string; updated_at: string
}
interface MessageRow { id: string; author: 'customer' | 'team'; body: string; created_at: string }

const toTicket = (t: TicketRow) => ({
  id: t.id, subject: t.subject, status: t.status, priority: t.priority, orderId: t.order_id, createdAt: t.created_at, updatedAt: t.updated_at,
})

const lookupSchema = z.object({
  id: z.string().trim().toUpperCase().regex(/^T-\d{3,8}$/, 'Ticket numbers look like T-1234.'),
  pin: z.string().trim().regex(/^\d{6}$/, 'The PIN has 6 digits.'),
})
const clientIp = (req: Request) => req.headers.get('x-nf-client-connection-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'

/** A password-reset ticket for someone who can't sign in, opened with its number and PIN. */
async function lookup(req: Request): Promise<Response> {
  const sql = db()
  const b = await body(req, lookupSchema)
  const ip = createHash('sha256').update(`ticket-lookup:${clientIp(req)}`).digest('hex').slice(0, 32)
  const [{ fails }] = (await sql`SELECT count(*)::int AS fails FROM identity_checks WHERE ip_hash = ${ip} AND NOT ok AND created_at > now() - interval '1 hour'`) as { fails: number }[]
  if (fails >= WRONG_PINS_PER_HOUR) throw new HttpError(429, 'Too many wrong tries. Please wait an hour, or ask Sylvie for help.')
  const [tickets, messages] = (await sql.transaction([
    sql`SELECT * FROM tickets WHERE id = ${b.id} AND kind = 'password_reset' AND pin_hash = ${pinHash(b.id, b.pin)}`,
    sql`SELECT m.id, m.author, m.body, m.created_at FROM ticket_messages m JOIN tickets t ON t.id = m.ticket_id
        WHERE t.id = ${b.id} AND t.kind = 'password_reset' AND t.pin_hash = ${pinHash(b.id, b.pin)} ORDER BY m.created_at, m.id`,
  ])) as [TicketRow[], MessageRow[]]
  await sql`INSERT INTO identity_checks (ip_hash, ok) VALUES (${ip}, ${tickets.length > 0})`
  if (!tickets.length) throw new HttpError(404, "That ticket number and PIN don't match.")
  const t = tickets[0]
  return json({
    ticket: {
      ...toTicket(t),
      messages: [
        { id: 'summary', author: 'sylvie' as const, body: t.summary, createdAt: t.created_at },
        ...messages.map((m) => ({ id: String(m.id), author: m.author, body: m.body, createdAt: m.created_at })),
      ],
    },
  })
}

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const [id, action] = new URL(req.url).pathname.replace(/^\/api\/tickets\/?/, '').split('/')
    if (req.method === 'POST' && id === 'lookup' && !action) return lookup(req)
    const user = await requireUser(req)
    const sql = db()

    if (req.method === 'GET' && !id) {
      const rows = (await sql`
        SELECT t.*, last.author AS last_author, last.created_at AS last_at
        FROM tickets t
        LEFT JOIN LATERAL (SELECT author, created_at FROM ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.created_at DESC LIMIT 1) last ON true
        WHERE t.user_id = ${user.id} ORDER BY t.updated_at DESC LIMIT 50`) as (TicketRow & { last_author: string | null })[]
      return json({ tickets: rows.map((t) => ({ ...toTicket(t), lastFrom: t.last_author ?? 'sylvie' })) })
    }

    const load = async () => {
      const [tickets, messages] = (await sql.transaction([
        sql`SELECT * FROM tickets WHERE id = ${id} AND user_id = ${user.id}`,
        sql`SELECT m.id, m.author, m.body, m.created_at FROM ticket_messages m JOIN tickets t ON t.id = m.ticket_id
            WHERE m.ticket_id = ${id} AND t.user_id = ${user.id} ORDER BY m.created_at, m.id`,
      ])) as [TicketRow[], MessageRow[]]
      // Someone else's ticket looks exactly like a missing one.
      if (!tickets.length) throw new HttpError(404, 'Ticket not found')
      const t = tickets[0]
      return {
        ...toTicket(t),
        conversationId: t.conversation_id,
        // Sylvie's summary opens the thread.
        messages: [
          { id: 'summary', author: 'sylvie' as const, body: t.summary, createdAt: t.created_at },
          ...messages.map((m) => ({ id: String(m.id), author: m.author, body: m.body, createdAt: m.created_at })),
        ],
      }
    }

    if (req.method === 'GET' && id && !action) return json({ ticket: await load() })

    if (req.method === 'POST' && id && action === 'messages') {
      const { body: text } = await body(req, messageSchema)
      const rows = (await sql`SELECT (SELECT count(*)::int FROM ticket_messages m WHERE m.ticket_id = t.id) AS n
        FROM tickets t WHERE t.id = ${id} AND t.user_id = ${user.id}`) as { n: number }[]
      if (!rows.length) throw new HttpError(404, 'Ticket not found')
      if (rows[0].n >= MAX_MESSAGES) throw new HttpError(400, 'This ticket is full. Ask Sylvie to open a new one.')
      await sql.transaction([
        sql`INSERT INTO ticket_messages (ticket_id, author, body) VALUES (${id}, 'customer', ${text})`,
        // Back in the team's queue: a closed or answered ticket is open again.
        sql`UPDATE tickets SET status = 'open', updated_at = now() WHERE id = ${id} AND user_id = ${user.id}`,
      ])
      return json({ ticket: await load() }, 201)
    }

    if (req.method === 'POST' && id && action === 'close') {
      const done = (await sql`UPDATE tickets SET status = 'closed', updated_at = now() WHERE id = ${id} AND user_id = ${user.id} RETURNING id`) as unknown[]
      if (!done.length) throw new HttpError(404, 'Ticket not found')
      return json({ ticket: await load() })
    }

    throw new HttpError(405, 'Method not allowed')
  })
