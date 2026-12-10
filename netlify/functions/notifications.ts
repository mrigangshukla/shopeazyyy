// /api/notifications: the signed-in customer's bell (there is no email).
//   GET          -> {unread, items}   the latest 20
//   POST read    -> marks them all read
import type { Config } from '@netlify/functions'
import { db } from '../lib/db.ts'
import { handle, HttpError, json } from '../lib/http.ts'
import { requireUser } from '../lib/session.ts'

export const config: Config = { path: ['/api/notifications', '/api/notifications/*'] }

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const user = await requireUser(req)
    const sql = db()
    const action = new URL(req.url).pathname.replace(/^\/api\/notifications\/?/, '')
    if (req.method === 'POST' && action === 'read') {
      await sql`UPDATE notifications SET read_at = now() WHERE user_id = ${user.id} AND read_at IS NULL`
    } else if (req.method !== 'GET' || action) {
      throw new HttpError(404, 'Not found')
    }
    const [items, [{ unread }]] = (await sql.transaction([
      sql`SELECT id, kind, title, link, read_at, created_at FROM notifications WHERE user_id = ${user.id} ORDER BY created_at DESC LIMIT 20`,
      sql`SELECT count(*)::int AS unread FROM notifications WHERE user_id = ${user.id} AND read_at IS NULL`,
    ])) as [{ id: string; kind: string; title: string; link: string | null; read_at: string | null; created_at: string }[], { unread: number }[]]
    return json({ unread, items: items.map((n) => ({ id: Number(n.id), kind: n.kind, title: n.title, link: n.link, read: n.read_at !== null, at: n.created_at })) })
  })
