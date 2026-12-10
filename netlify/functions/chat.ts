// /api/chat: talk to Sylvie.
//   POST /api/chat  {message, conversationId?, token?, channel?} → newline-delimited JSON events (see shared/chat.ts)
//   GET  /api/chat?conversationId=&token=                        → the conversation so far, to restore the widget
// Signed-in customers' conversations belong to their account. Guests get a random token for their
// conversation (only its hash is stored), so nobody else can read or continue it.
import { createHash, randomBytes } from 'node:crypto'
import type { Config } from '@netlify/functions'
import { chatSchema, type ChatEvent, type ChatHistory, type Channel } from '../../shared/chat.ts'
import type { PersonaData } from '../../shared/seed/generate.ts'
import { runTurn, type TurnResult } from '../lib/ai/agent.ts'
import type { Message } from '../lib/ai/client.ts'
import { systemPrompt, toModelHistory, withLanguageHint, type CustomerContext, type StoredMessage } from '../lib/ai/context.ts'
import { buildChain, chainOptionsFrom } from '../lib/ai/providers.ts'
import { hashIp, ist, runTool, toolSpecs, type ToolContext } from '../lib/ai/tools.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, json } from '../lib/http.ts'
import { currentUser, type UserRow } from '../lib/session.ts'

export const config: Config = { path: ['/api/chat'] }

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

interface ConversationRow { id: string; user_id: string | null; access_hash: string | null; verified_orders: string[]; topic: string | null }

/** The conversation if this browser may use it, otherwise null. A guest's conversation is claimed when they sign in. */
async function openConversation(id: string | undefined, token: string | undefined, user: UserRow | null): Promise<ConversationRow | null> {
  if (!id) return null
  const sql = db()
  const rows = (await sql`SELECT id, user_id, access_hash, verified_orders, topic FROM conversations WHERE id = ${id}`) as ConversationRow[]
  const c = rows[0]
  if (!c) return null
  if (c.user_id) return user?.id === c.user_id ? c : null
  if (!token || !c.access_hash || sha256(token) !== c.access_hash) return null
  if (user) {
    await sql`UPDATE conversations SET user_id = ${user.id} WHERE id = ${c.id} AND user_id IS NULL`
    c.user_id = user.id
  }
  return c
}

async function history(req: Request): Promise<Response> {
  const sql = db()
  const url = new URL(req.url)
  const user = await currentUser(req)
  let c = await openConversation(url.searchParams.get('conversationId') ?? undefined, url.searchParams.get('token') ?? undefined, user)
  if (!c && user && !url.searchParams.get('conversationId')) {
    // Signed in on a new device: pick up today's conversation.
    const rows = (await sql`SELECT id, user_id, access_hash, verified_orders, topic FROM conversations
      WHERE user_id = ${user.id} AND coalesce(updated_at, started_at) > now() - interval '24 hours' ORDER BY coalesce(updated_at, started_at) DESC LIMIT 1`) as ConversationRow[]
    c = rows[0] ?? null
  }
  if (!c) return json({ conversationId: null, messages: [], pendingAction: null } satisfies ChatHistory)
  const [msgs, actions] = (await sql.transaction([
    sql`SELECT role, content, created_at FROM messages WHERE conversation_id = ${c.id} AND role IN ('customer', 'sylvie', 'admin') AND content <> '' ORDER BY id`,
    sql`SELECT id, summary FROM agent_actions WHERE conversation_id = ${c.id} AND status = 'proposed' AND created_at > now() - interval '30 minutes' ORDER BY created_at DESC LIMIT 1`,
  ])) as [{ role: 'customer' | 'sylvie' | 'admin'; content: string; created_at: string }[], { id: string; summary: string }[]]
  return json({
    conversationId: c.id,
    messages: msgs.map((m) => ({ role: m.role, content: m.content, at: new Date(m.created_at).toISOString() })),
    pendingAction: actions[0] ?? null,
  } satisfies ChatHistory)
}

async function loadCustomer(user: UserRow | null, c: ConversationRow): Promise<{ customer: CustomerContext; persona: PersonaData | null }> {
  if (!user) {
    return { persona: null, customer: { name: null, signedIn: false, verifiedOrders: c.verified_orders, persona: null, recent: [], openTickets: [], walletBalance: null } }
  }
  const sql = db()
  const [personas, recent, tickets] = (await sql.transaction([
    sql`SELECT data FROM personas WHERE user_id = ${user.id}`,
    sql`SELECT channel, coalesce(summary, topic) AS summary, started_at FROM conversations
        WHERE user_id = ${user.id} AND id <> ${c.id} AND coalesce(summary, topic) IS NOT NULL ORDER BY started_at DESC LIMIT 3`,
    sql`SELECT id, subject, status FROM tickets WHERE user_id = ${user.id} AND status <> 'closed' ORDER BY created_at DESC LIMIT 5`,
  ])) as [{ data: PersonaData }[], { channel: string; summary: string; started_at: string }[], { id: string; subject: string; status: string }[]]
  const persona = personas[0]?.data ?? null
  return {
    persona,
    customer: {
      name: user.name, signedIn: true, verifiedOrders: c.verified_orders, persona, walletBalance: user.wallet_balance,
      recent: recent.map((r) => ({ when: ist(r.started_at), channel: r.channel, summary: r.summary })),
      openTickets: tickets,
    },
  }
}

const clientIp = (req: Request) => req.headers.get('x-nf-client-connection-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'

/** When no provider could answer: hand the message to the team if we know who to answer. */
async function agentsBusy(user: UserRow | null, c: ConversationRow, message: string, channel: Channel): Promise<{ reply: string; ticketId?: string }> {
  const sql = db()
  const orderOwner = !user && c.verified_orders.length
    ? ((await sql`SELECT user_id FROM orders WHERE id = ${c.verified_orders[0]}`)[0]?.user_id as string | undefined)
    : undefined
  const userId = user?.id ?? orderOwner
  if (!userId) return { reply: "Sorry, all our agents are busy right now. Please try again in a minute, or sign in so I can pass your message to the team." }
  const [{ id }] = (await sql`INSERT INTO tickets (id, user_id, conversation_id, order_id, subject, summary, priority, source)
    VALUES ('T-' || nextval('ticket_number_seq'), ${userId}, ${c.id}, ${c.verified_orders[0] ?? null}, 'Message while Sylvie was unavailable',
            ${`Sent by ${channel}: ${message}`}, 'normal', 'agents_busy') RETURNING id`) as { id: string }[]
  return { ticketId: id, reply: `Sorry, all our agents are busy right now. I've passed your message to the team as ticket ${id}; they'll reply in "My tickets" on your account.` }
}

async function chat(req: Request): Promise<Response> {
  const sql = db()
  const input = await body(req, chatSchema)
  const user = await currentUser(req)

  let token: string | undefined
  let c = await openConversation(input.conversationId, input.token, user)
  if (!c) {
    const id = `CV${randomBytes(6).toString('hex')}`
    if (!user) token = randomBytes(24).toString('base64url')
    await sql`INSERT INTO conversations (id, user_id, channel, topic, access_hash, started_at, updated_at)
      VALUES (${id}, ${user?.id ?? null}, ${input.channel}, ${input.message.slice(0, 120)}, ${token ? sha256(token) : null}, now(), now())`
    c = { id, user_id: user?.id ?? null, access_hash: null, verified_orders: [], topic: input.message.slice(0, 120) }
  }
  const conv = c

  const [, [turn], rows, settings] = (await sql.transaction([
    sql`INSERT INTO messages (conversation_id, role, content) VALUES (${conv.id}, 'customer', ${input.message})`,
    sql`INSERT INTO chat_turns (conversation_id, channel) VALUES (${conv.id}, ${input.channel}) RETURNING id`,
    sql`SELECT role, content, tool_calls, tool_call_id FROM messages WHERE conversation_id = ${conv.id} ORDER BY id`,
    sql`SELECT value FROM settings WHERE key = 'ai'`,
  ])) as [unknown, { id: string }[], StoredMessage[], { value: unknown }[]]
  const turnId = Number(turn.id)
  const { customer, persona } = await loadCustomer(user, conv)
  // The admin page's switches (force a provider, pretend one is out of quota).
  const opts = chainOptionsFrom(settings[0]?.value)
  const chain = buildChain(opts)
  const started = Date.now()

  const enc = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: ChatEvent) => controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`))
      try {
        send({ type: 'start', conversationId: conv.id, ...(token ? { token } : {}) })
        const ctx: ToolContext = {
          sql, user, persona, turnId, emit: send, ipHash: hashIp(clientIp(req)),
          conversation: { id: conv.id, verifiedOrders: [...conv.verified_orders] },
        }
        const result: TurnResult = await runTurn({
          chain, simulateDown: opts.simulateDown,
          systemFor: (p) => systemPrompt(p, input.channel, { ...customer, verifiedOrders: ctx.conversation.verifiedOrders }, new Date(), input.message),
          history: withLanguageHint(toModelHistory(rows)),
          tools: toolSpecs(ctx),
          runTool: (call) => runTool(ctx, call),
          onEvent: send,
        })

        let added: Message[] = result.added
        let ticketId: string | undefined
        if (result.outcome === 'all_failed') {
          const busy = await agentsBusy(user, { ...conv, verified_orders: ctx.conversation.verifiedOrders }, input.message, input.channel)
          ticketId = busy.ticketId
          send({ type: 'reset' })
          send({ type: 'text', delta: busy.reply })
          added = [...added, { role: 'assistant', content: busy.reply }]
        }
        await save(turnId, conv.id, added, result, Date.now() - started)
        send({ type: 'done', provider: result.provider, model: result.model, ...(ticketId ? { ticketId } : {}) })
      } catch (err) {
        console.error('chat failed', err)
        await sql`UPDATE chat_turns SET outcome = 'error', latency_ms = ${Date.now() - started} WHERE id = ${turnId}`.catch(() => {})
        send({ type: 'error', message: 'Something went wrong on our side. Please try again.' })
      } finally {
        controller.close()
      }
    },
  })
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } })
}

async function save(turnId: number, conversationId: string, added: Message[], r: TurnResult, latency: number) {
  const sql = db()
  const rows = added.map((m) => ({
    role: m.role === 'tool' ? 'tool' : 'sylvie',
    content: m.content ?? '',
    tool_calls: m.role === 'assistant' && m.tool_calls?.length ? m.tool_calls : null,
    tool_call_id: m.role === 'tool' ? m.tool_call_id : null,
  }))
  await sql.transaction([
    sql.query(
      `INSERT INTO messages (conversation_id, role, content, tool_calls, tool_call_id, provider, model, turn_id)
       SELECT $1, x.role, x.content, x.tool_calls, x.tool_call_id, $2, $3, $4
       FROM ROWS FROM (jsonb_to_recordset($5::jsonb) AS (role text, content text, tool_calls jsonb, tool_call_id text)) WITH ORDINALITY AS x(role, content, tool_calls, tool_call_id, n)
       ORDER BY x.n`,
      [conversationId, r.provider, r.model, turnId, JSON.stringify(rows)],
    ),
    sql`UPDATE chat_turns SET provider = ${r.provider}, model = ${r.model}, attempts = ${JSON.stringify(r.attempts)}::jsonb, fallback_reason = ${r.fallbackReason},
          tools = ${r.tools}::text[], latency_ms = ${latency}, outcome = ${r.outcome} WHERE id = ${turnId}`,
    sql`UPDATE conversations SET updated_at = now() WHERE id = ${conversationId}`,
  ])
}

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    if (req.method === 'GET') return history(req)
    if (req.method === 'POST') return chat(req)
    throw new HttpError(405, 'Method not allowed')
  })
