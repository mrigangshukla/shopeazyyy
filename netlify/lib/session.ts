// Cookie sessions. The cookie holds a random token; the database stores only its SHA-256.
import { createHash, randomBytes } from 'node:crypto'
import { readCookie, SESSION_COOKIE, SESSION_DAYS } from '../../shared/auth/rules.ts'
import { db } from './db.ts'
import { HttpError } from './http.ts'

export interface UserRow {
  id: string; username: string; email: string; name: string | null; phone: string | null; avatar: string | null
  password_hash: string; wallet_balance: number; is_demo: boolean
  failed_logins: number; locked_until: string | null; created_at: string
}

/** The account as the browser sees it. */
export function publicUser(u: UserRow) {
  return {
    id: u.id, username: u.username, email: u.email, name: u.name, phone: u.phone, avatar: u.avatar,
    walletBalance: u.wallet_balance, isDemo: u.is_demo, createdAt: u.created_at,
  }
}
export type PublicUser = ReturnType<typeof publicUser>

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  await db()`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (${sha256(token)}, ${userId}, now() + make_interval(days => ${SESSION_DAYS}))`
  return token
}

export async function currentUser(req: Request): Promise<UserRow | null> {
  const token = readCookie(req.headers.get('cookie'), SESSION_COOKIE)
  if (!token) return null
  const rows = (await db()`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ${sha256(token)} AND s.expires_at > now()`) as UserRow[]
  return rows[0] ?? null
}

export async function requireUser(req: Request): Promise<UserRow> {
  const u = await currentUser(req)
  if (!u) throw new HttpError(401, 'Please sign in first.')
  return u
}

export async function endSession(req: Request): Promise<void> {
  const token = readCookie(req.headers.get('cookie'), SESSION_COOKIE)
  if (token) await db()`DELETE FROM sessions WHERE token_hash = ${sha256(token)}`
}

/** Signs the user out everywhere except, optionally, the current session. */
export async function endOtherSessions(userId: string, req?: Request): Promise<void> {
  const token = req ? readCookie(req.headers.get('cookie'), SESSION_COOKIE) : null
  await db()`DELETE FROM sessions WHERE user_id = ${userId} AND token_hash <> ${token ? sha256(token) : ''}`
}
