// /api/chat: talk to Sylvie.
//   POST /api/chat  {message, conversationId?, token?, channel?} → newline-delimited JSON events (see shared/chat.ts)
//   GET  /api/chat?conversationId=&token=                        → the conversation so far, to restore the widget
//   (POST may carry a photo for photo search: see netlify/lib/ai/look.ts)
//   GET  /api/chat/opener                                        → Sylvie's first words for a signed-in customer (shared/opener.ts)
//   POST /api/chat/human {conversationId, token?}                → "Talk to a person" (shared/live.ts)
//   GET  /api/chat/live?conversationId=&token=&after=            → the team's messages since `after`, and who answers now
// While a team member has the chat, POST /api/chat stores the message and Sylvie stays quiet.
// Signed-in customers' conversations belong to their account. Guests get a random token for their
// conversation (only its hash is stored), so nobody else can read or continue it.
import { createHash, randomBytes } from 'node:crypto'
import type { Config } from '@netlify/functions'
import { chatSchema, humanSchema, type ChatEvent, type ChatHistory, type Channel, type LiveUpdate } from '../../shared/chat.ts'
import { liveState, type LiveTimes } from '../../shared/live.ts'
import { runTurn, type TurnResult } from '../lib/ai/agent.ts'
import type { Message } from '../lib/ai/client.ts'
import { lookAtPhoto } from '../lib/ai/look.ts'
import { photoNote } from '../../shared/photo.ts'
import { customerUpdates, requestHuman, toChatMessage } from '../lib/live.ts'
import { loadOpener } from '../lib/opener.ts'
import { detectUpset } from '../../shared/upset.ts'
import { systemPrompt, toModelHistory, withLanguageHint, languageHint, type StoredMessage } from '../lib/ai/context.ts'
import { loadCustomer } from '../lib/ai/customer.ts'
import { buildChain, chainOptionsFrom } from '../lib/ai/providers.ts'
import { coolingMap, type CoolingRow } from '../lib/ai/quota.ts'
import { hashIp, runTool, toolSpecs, type ToolContext } from '../lib/ai/tools.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, json } from '../lib/http.ts'
import { currentUser, type UserRow } from '../lib/session.ts'

export const config: Config = { path: ['/api/chat', '/api/chat/opener', '/api/chat/human', '/api/chat/live'] }

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

interface ConversationRow extends LiveTimes { id: string; user_id: string | null; access_hash: string | null; verified_orders: string[]; topic: string | null }

/** The conversation if this browser may use it, otherwise null. A guest's conversation is claimed when they sign in. */
async function openConversation(id: string | undefined, token: string | undefined, user: UserRow | null): Promise<ConversationRow | null> {
  if (!id) return null
  const sql = db()
  const rows = (await sql`SELECT id, user_id, access_hash, verified_orders, topic, human_requested_at, human_joined_at, human_left_at FROM conversations WHERE id = ${id}`) as ConversationRow[]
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
    const rows = (await sql`SELECT id, user_id, access_hash, verified_orders, topic, human_requested_at, human_joined_at, human_left_at FROM conversations
      WHERE user_id = ${user.id} AND coalesce(updated_at, started_at) > now() - interval '24 hours' ORDER BY coalesce(updated_at, started_at) DESC LIMIT 1`) as ConversationRow[]
    c = rows[0] ?? null
  }
  if (!c) return json({ conversationId: null, messages: [], pendingAction: null, live: 'sylvie' } satisfies ChatHistory)
  const [msgs, actions] = (await sql.transaction([
    sql`SELECT id, role, content, created_at FROM messages WHERE conversation_id = ${c.id} AND role IN ('customer', 'sylvie', 'admin') AND content <> '' AND tool_calls IS NULL ORDER BY id`,
    sql`SELECT id, summary FROM agent_actions WHERE conversation_id = ${c.id} AND status = 'proposed' AND created_at > now() - interval '30 minutes' ORDER BY created_at DESC LIMIT 1`,
  ])) as [{ id: string; role: 'customer' | 'sylvie' | 'admin'; content: string; created_at: string }[], { id: string; summary: string }[]]
  return json({
    conversationId: c.id,
    messages: msgs.map(toChatMessage),
    pendingAction: actions[0] ?? null,
    live: liveState(c),
  } satisfies ChatHistory)
}

/** The customer's poll while a person is asked for or in the chat. */
async function liveUpdates(req: Request): Promise<Response> {
  const url = new URL(req.url)
  const c = await openConversation(url.searchParams.get('conversationId') ?? undefined, url.searchParams.get('token') ?? undefined, await currentUser(req))
  if (!c) throw new HttpError(404, 'No such conversation.')
  const after = Math.max(0, Number(url.searchParams.get('after')) || 0)
  return json({ live: liveState(c), messages: await customerUpdates(db(), c.id, after) } satisfies LiveUpdate, 200, { 'cache-control': 'no-store' })
}

async function askForHuman(req: Request): Promise<Response> {
  const input = await body(req, humanSchema)
  const c = await openConversation(input.conversationId, input.token, await currentUser(req))
  if (!c) throw new HttpError(404, 'No such conversation.')
  return json(await requestHuman(db(), c.id))
}

/** A team member has the chat: keep the message for them, and don't ask Sylvie. */
function toTheTeam(conv: ConversationRow, message: string, channel: Channel, token?: string): Promise<Response> {
  const sql = db()
  return sql
    .transaction([
      sql`INSERT INTO messages (conversation_id, role, content) VALUES (${conv.id}, 'customer', ${message})`,
      sql`UPDATE conversations SET updated_at = now() WHERE id = ${conv.id}`,
    ])
    .then(() => {
      const events: ChatEvent[] = [
        { type: 'start', conversationId: conv.id, ...(token ? { token } : {}) },
        { type: 'live', state: 'human' },
        // A voice call can't show the team's typed replies: say so out loud.
        ...(channel === 'voice' ? [{ type: 'text', delta: 'A team member has joined this chat. Please carry on in the chat window.' } as const] : []),
        { type: 'done', provider: null, model: null },
      ]
      return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(''), { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } })
    })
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
  if (liveState(conv) === 'human') return toTheTeam(conv, input.message, input.channel, token)

  // Photo search: a vision model says what's in the photo; only that description is saved, inside
  // the customer's message, and Sylvie searches from it. The photo itself goes no further.
  let stored = input.message
  let looked = false
  if (input.photo) {
    const [s, cool] = (await sql.transaction([
      sql`SELECT value FROM settings WHERE key = 'ai'`,
      sql`SELECT provider, model, cooling_until AS until FROM model_status WHERE cooling_until > now()`,
    ])) as [{ value: unknown }[], CoolingRow[]]
    const o = chainOptionsFrom(s[0]?.value)
    const seen = await lookAtPhoto({ chain: buildChain(o), photo: input.photo, coolingUntil: coolingMap(cool), simulateDown: o.simulateDown })
    stored = `${photoNote(seen?.look ?? null)}\n${input.message}`
    looked = Boolean(seen)
  }

  const [, [turn], rows, settings, cooling] = (await sql.transaction([
    sql`INSERT INTO messages (conversation_id, role, content) VALUES (${conv.id}, 'customer', ${stored})`,
    sql`INSERT INTO chat_turns (conversation_id, channel) VALUES (${conv.id}, ${input.channel}) RETURNING id`,
    sql`SELECT role, content, tool_calls, tool_call_id FROM messages WHERE conversation_id = ${conv.id} ORDER BY id`,
    sql`SELECT value FROM settings WHERE key = 'ai'`,
    sql`SELECT provider, model, cooling_until AS until FROM model_status WHERE cooling_until > now()`,
  ])) as [unknown, { id: string }[], StoredMessage[], { value: unknown }[], CoolingRow[]]
  const turnId = Number(turn.id)
  // Earlier customer messages: everything but the one just saved.
  const upset = detectUpset(input.message, rows.filter((r) => r.role === 'customer').slice(0, -1).map((r) => r.content))
  if (upset.upset) await sql`UPDATE chat_turns SET upset = true WHERE id = ${turnId}`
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
          chain, simulateDown: opts.simulateDown, coolingUntil: coolingMap(cooling),
          systemFor: (p) => systemPrompt(p, input.channel, { ...customer, verifiedOrders: ctx.conversation.verifiedOrders }, new Date(), input.message, upset.upset ? upset.signals : undefined),
          history: withLanguageHint(toModelHistory(rows)),
          languageHint: languageHint(input.message),
          tools: toolSpecs(ctx),
          runTool: (call) => runTool(ctx, call),
          onEvent: send,
        })

        if (looked) result.tools.unshift('look_at_photo')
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
    // Models that ran out of quota: skip them until it resets (see netlify/lib/ai/quota.ts).
    ...r.cooldowns.map((c) => sql`INSERT INTO model_status (provider, model, cooling_until) VALUES (${c.provider}, ${c.model}, ${c.until.toISOString()})
      ON CONFLICT (provider, model) DO UPDATE SET cooling_until = EXCLUDED.cooling_until, updated_at = now()`),
  ])
}

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    if (req.method === 'GET' && new URL(req.url).pathname.endsWith('/opener')) {
      const user = await currentUser(req)
      return json({ opener: user ? await loadOpener(db(), user.id) : null }, 200, { 'cache-control': 'no-store' })
    }
    const path = new URL(req.url).pathname
    if (req.method === 'GET' && path.endsWith('/live')) return liveUpdates(req)
    if (req.method === 'POST' && path.endsWith('/human')) return askForHuman(req)
    if (req.method === 'GET') return history(req)
    if (req.method === 'POST') return chat(req)
    throw new HttpError(405, 'Method not allowed')
  })
