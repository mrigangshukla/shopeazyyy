// Admin sign-in: one shared password (the ADMIN_PASSWORD env var) opens a 12-hour session. The
// cookie holds a random token; the database keeps only its SHA-256, like customer sessions.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { ADMIN_COOKIE, ADMIN_LOCK_MINUTES, ADMIN_MAX_FAILS, ADMIN_SESSION_HOURS } from '../../shared/admin.ts'
import { readCookie } from '../../shared/auth/rules.ts'
import { db } from './db.ts'
import { HttpError } from './http.ts'

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

export const clientIp = (req: Request) => req.headers.get('x-nf-client-connection-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
const ipHash = (req: Request) => sha256(`admin:${clientIp(req)}`).slice(0, 32)

/** Compares without leaking, through timing, how much of the password matched. */
function samePassword(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest()
  const b = createHash('sha256').update(expected).digest()
  return timingSafeEqual(a, b)
}

/** Checks the password and returns a session token, or throws (wrong, locked, or not set up). */
export async function adminSignIn(req: Request, password: string, env = process.env): Promise<string> {
  const expected = env.ADMIN_PASSWORD
  if (!expected || expected.length < 12) throw new HttpError(503, 'Admin is not set up: ADMIN_PASSWORD (12+ characters) is missing.')
  const sql = db()
  const ip = ipHash(req)
  const [{ fails }] = (await sql`SELECT count(*)::int AS fails FROM admin_logins
    WHERE ip_hash = ${ip} AND NOT ok AND created_at > now() - make_interval(mins => ${ADMIN_LOCK_MINUTES})`) as { fails: number }[]
  if (fails >= ADMIN_MAX_FAILS) throw new HttpError(429, `Too many wrong passwords. Try again in ${ADMIN_LOCK_MINUTES} minutes.`)
  const ok = samePassword(password, expected)
  await sql`INSERT INTO admin_logins (ip_hash, ok) VALUES (${ip}, ${ok})`
  if (!ok) throw new HttpError(401, 'Wrong password.')
  const token = randomBytes(32).toString('base64url')
  await sql.transaction([
    sql`DELETE FROM admin_sessions WHERE expires_at < now()`,
    sql`INSERT INTO admin_sessions (token_hash, expires_at) VALUES (${sha256(token)}, now() + make_interval(hours => ${ADMIN_SESSION_HOURS}))`,
  ])
  return token
}

export async function isAdmin(req: Request): Promise<boolean> {
  const token = readCookie(req.headers.get('cookie'), ADMIN_COOKIE)
  if (!token) return false
  const rows = await db()`SELECT 1 FROM admin_sessions WHERE token_hash = ${sha256(token)} AND expires_at > now()`
  return rows.length > 0
}

export async function requireAdmin(req: Request): Promise<void> {
  if (!(await isAdmin(req))) throw new HttpError(401, 'Admin sign-in needed.')
}

export async function adminSignOut(req: Request): Promise<void> {
  const token = readCookie(req.headers.get('cookie'), ADMIN_COOKIE)
  if (token) await db()`DELETE FROM admin_sessions WHERE token_hash = ${sha256(token)}`
}

// Strict SameSite: admin pages are never opened from another site's link with the session.
export const adminCookie = (token: string, secure: boolean) =>
  [`${ADMIN_COOKIE}=${token}`, 'Path=/api/admin', 'HttpOnly', 'SameSite=Strict', `Max-Age=${ADMIN_SESSION_HOURS * 3600}`, secure ? 'Secure' : ''].filter(Boolean).join('; ')
export const clearAdminCookie = (secure: boolean) =>
  [`${ADMIN_COOKIE}=`, 'Path=/api/admin', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0', secure ? 'Secure' : ''].filter(Boolean).join('; ')
