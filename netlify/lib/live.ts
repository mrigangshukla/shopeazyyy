// Live human takeover, server side (rules in shared/live.ts). Used by /api/chat (customer) and
// /api/admin/live* (team). Every change is a row in messages, so the transcript, the admin replay
// and Sylvie's own history all see the same conversation.
import type { ChatMessage } from '../../shared/chat.ts'
import { adminOnline, LIVE_TEXT, LIVE_WINDOW_MINUTES, liveState, type LiveState, type LiveTimes } from '../../shared/live.ts'
import type { db } from './db.ts'
import { HttpError } from './http.ts'

type Sql = ReturnType<typeof db>
interface MessageRow { id: string | number; role: ChatMessage['role']; content: string; created_at: string }

export const toChatMessage = (m: MessageRow): ChatMessage => ({ id: Number(m.id), role: m.role, content: m.content, at: new Date(m.created_at).toISOString() })

export async function conversationLive(sql: Sql, id: string): Promise<LiveState> {
  const rows = (await sql`SELECT human_requested_at, human_joined_at, human_left_at FROM conversations WHERE id = ${id}`) as LiveTimes[]
  return rows[0] ? liveState(rows[0]) : 'sylvie'
}

/**
 * For the customer's poll: what the team wrote, and what was said on Sylvie's behalf when the chat
 * changed hands (those have no turn), after message `after`. Their own messages and Sylvie's AI
 * replies already reached them through the chat stream.
 */
export async function customerUpdates(sql: Sql, id: string, after: number): Promise<ChatMessage[]> {
  const rows = (await sql`SELECT id, role, content, created_at FROM messages
    WHERE conversation_id = ${id} AND id > ${after} AND content <> '' AND tool_calls IS NULL
      AND (role = 'admin' OR (role = 'sylvie' AND turn_id IS NULL))
    ORDER BY id`) as MessageRow[]
  return rows.map(toChatMessage)
}

async function say(sql: Sql, id: string, role: 'sylvie' | 'admin', content: string): Promise<ChatMessage> {
  const [row] = (await sql.transaction([
    sql`INSERT INTO messages (conversation_id, role, content, created_at) VALUES (${id}, ${role}, ${content}, now()) RETURNING id, role, content, created_at`,
    sql`UPDATE conversations SET updated_at = now() WHERE id = ${id}`,
  ]))[0] as MessageRow[]
  return toChatMessage(row)
}

/** "Talk to a person": flags the chat for the team if someone has /admin open, otherwise says nobody is. */
export async function requestHuman(sql: Sql, id: string): Promise<{ live: LiveState; message: ChatMessage }> {
  const current = await conversationLive(sql, id)
  if (current === 'human') throw new HttpError(409, 'A team member is already in this chat.')
  const [presence] = (await sql`SELECT last_seen FROM admin_presence WHERE id = 1`) as { last_seen: string }[]
  if (!adminOnline(presence?.last_seen)) return { live: current, message: await say(sql, id, 'sylvie', LIVE_TEXT.offline) }
  await sql`UPDATE conversations SET human_requested_at = now() WHERE id = ${id}`
  return { live: 'waiting', message: await say(sql, id, 'sylvie', LIVE_TEXT.waiting) }
}

// ---- the team's side ----

export const heartbeat = (sql: Sql) =>
  sql`INSERT INTO admin_presence (id, last_seen) VALUES (1, now()) ON CONFLICT (id) DO UPDATE SET last_seen = now()`

export interface LiveRow {
  id: string
  channel: string
  username: string | null
  topic: string | null
  updated_at: string
  last_message: string | null
  upset: boolean
  live: LiveState
}

/** Conversations active in the last few minutes, or with a person asked for or in them: waiting first, then taken over, then upset. */
export async function liveList(sql: Sql): Promise<LiveRow[]> {
  const rows = (await sql`SELECT c.id, c.channel, c.topic, coalesce(c.updated_at, c.started_at) AS updated_at, u.username,
      c.human_requested_at, c.human_joined_at, c.human_left_at,
      (SELECT m.content FROM messages m WHERE m.conversation_id = c.id AND m.role = 'customer' ORDER BY m.id DESC LIMIT 1) AS last_message,
      EXISTS (SELECT 1 FROM chat_turns t WHERE t.conversation_id = c.id AND t.upset) AS upset
    FROM conversations c LEFT JOIN users u ON u.id = c.user_id
    WHERE coalesce(c.updated_at, c.started_at) > now() - make_interval(mins => ${LIVE_WINDOW_MINUTES})
       OR (c.human_joined_at IS NOT NULL AND (c.human_left_at IS NULL OR c.human_left_at < c.human_joined_at))
    ORDER BY coalesce(c.updated_at, c.started_at) DESC LIMIT 50`) as (LiveRow & LiveTimes)[]
  const rank = (r: LiveRow) => (r.live === 'waiting' ? 0 : r.live === 'human' ? 1 : r.upset ? 2 : 3)
  return rows
    .map(({ human_requested_at, human_joined_at, human_left_at, ...r }) => ({
      ...r,
      last_message: r.last_message?.slice(0, 160) ?? null,
      live: liveState({ human_requested_at, human_joined_at, human_left_at }),
    }))
    .sort((a, b) => rank(a) - rank(b))
}

/** One conversation for the Live tab: everything a person would see, after message `after`. */
export async function liveConversation(sql: Sql, id: string, after: number) {
  const [convs, msgs] = (await sql.transaction([
    sql`SELECT c.id, c.channel, c.topic, c.verified_orders, u.username, c.human_requested_at, c.human_joined_at, c.human_left_at
        FROM conversations c LEFT JOIN users u ON u.id = c.user_id WHERE c.id = ${id}`,
    sql`SELECT id, role, content, created_at FROM messages WHERE conversation_id = ${id} AND id > ${after}
        AND role IN ('customer', 'sylvie', 'admin') AND content <> '' AND tool_calls IS NULL ORDER BY id`,
  ])) as [({ id: string; channel: string; topic: string | null; verified_orders: string[]; username: string | null } & LiveTimes)[], MessageRow[]]
  const c = convs[0]
  if (!c) throw new HttpError(404, 'No such conversation.')
  const { human_requested_at, human_joined_at, human_left_at, ...info } = c
  return { ...info, live: liveState({ human_requested_at, human_joined_at, human_left_at }), messages: msgs.map(toChatMessage) }
}

export async function join(sql: Sql, id: string): Promise<ChatMessage> {
  const state = await conversationLive(sql, id)
  if (state === 'human') throw new HttpError(409, 'Someone from the team is already in this chat.')
  const rows = await sql`UPDATE conversations SET human_joined_at = now() WHERE id = ${id} RETURNING id`
  if (!rows.length) throw new HttpError(404, 'No such conversation.')
  return say(sql, id, 'admin', LIVE_TEXT.joined)
}

export async function handBack(sql: Sql, id: string): Promise<ChatMessage> {
  if ((await conversationLive(sql, id)) !== 'human') throw new HttpError(409, 'Nobody from the team is in this chat.')
  await sql`UPDATE conversations SET human_left_at = now() WHERE id = ${id}`
  return say(sql, id, 'sylvie', LIVE_TEXT.handedBack)
}

export async function teamMessage(sql: Sql, id: string, text: string): Promise<ChatMessage> {
  if ((await conversationLive(sql, id)) !== 'human') throw new HttpError(409, 'Join the chat first.')
  return say(sql, id, 'admin', text)
}
