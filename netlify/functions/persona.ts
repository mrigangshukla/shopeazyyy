// /api/persona: "What Sylvie knows about me". The signed-in customer can see their persona and the
// chat summaries Sylvie recalls, correct the persona, stop Sylvie learning from new chats, or
// clear everything.
//   GET                        persona, learning switch, recent summaries
//   PUT    { persona }         replace it with the customer's edited version
//   PUT    { learning }        turn learning from chats on or off
//   DELETE                     forget: persona and chat summaries (old chats are not re-read)
import type { Config } from '@netlify/functions'
import { z } from 'zod'
import { personaSchema, type PersonaData } from '../../shared/persona.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, json } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'

export const config: Config = { path: '/api/persona' }

const putBody = z.union([z.object({ persona: personaSchema }), z.object({ learning: z.boolean() })])

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const user = await requireUser(req)
    const sql = db()

    if (req.method === 'PUT') {
      const b = await body(req, putBody)
      if ('learning' in b) await sql`UPDATE users SET persona_learning = ${b.learning} WHERE id = ${user.id}`
      else await sql`INSERT INTO personas (user_id, data, updated_at) VALUES (${user.id}, ${JSON.stringify(b.persona)}::jsonb, now())
        ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`
    } else if (req.method === 'DELETE') {
      await sql.transaction([
        sql`DELETE FROM personas WHERE user_id = ${user.id}`,
        sql`UPDATE conversations SET summary = NULL, topic = NULL, persona_at = coalesce(updated_at, started_at) WHERE user_id = ${user.id}`,
      ])
    } else if (req.method !== 'GET') {
      throw new HttpError(405, 'Method not allowed')
    }

    const [personas, users, recent] = (await sql.transaction([
      sql`SELECT data, updated_at FROM personas WHERE user_id = ${user.id}`,
      sql`SELECT persona_learning FROM users WHERE id = ${user.id}`,
      sql`SELECT channel, coalesce(summary, topic) AS summary, started_at FROM conversations
          WHERE user_id = ${user.id} AND coalesce(summary, topic) IS NOT NULL ORDER BY started_at DESC LIMIT 3`,
    ])) as [{ data: PersonaData; updated_at: string }[], { persona_learning: boolean }[], { channel: string; summary: string; started_at: string }[]]
    return json({
      persona: personas[0]?.data ?? null,
      updatedAt: personas[0]?.updated_at ?? null,
      learning: users[0]?.persona_learning ?? true,
      recent: recent.map((r) => ({ channel: r.channel, summary: r.summary, at: r.started_at })),
    })
  })
