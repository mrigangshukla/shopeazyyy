// /api/auth/*: sign up, sign in, sign out, current user, change password, delete account.
import type { Config } from '@netlify/functions'
import { randomBytes } from 'node:crypto'
import { hashPassword, verifyPassword } from '../../shared/auth/password.ts'
import {
  afterFailedLogin, changePasswordSchema, clearSessionCookie, deleteSchema, isLocked, minutesLeft,
  sessionCookie, signInSchema, signUpSchema,
} from '../../shared/auth/rules.ts'
import { destroy } from '../lib/cloudinary.ts'
import { db } from '../lib/db.ts'
import { body, handle, HttpError, isSecure, json } from '../lib/http.ts'
import { createSession, currentUser, endOtherSessions, endSession, publicUser, requireUser, type UserRow } from '../lib/session.ts'

export const config: Config = { path: '/api/auth/*' }

let dummyHash: Promise<string> | null = null
const DEMO_BLOCKED = 'This is a shared demo account, so it can\'t be changed. Create your own account to try this.'

export default async (req: Request): Promise<Response> =>
  handle(async () => {
    const action = new URL(req.url).pathname.replace(/^\/api\/auth\/?/, '')
    const sql = db()

    if (req.method === 'GET' && action === 'me') {
      const u = await currentUser(req)
      return json({ user: u ? publicUser(u) : null })
    }
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed')

    switch (action) {
      case 'signup': {
        const input = await body(req, signUpSchema)
        const id = `U${randomBytes(5).toString('hex').toUpperCase()}`
        try {
          await sql`INSERT INTO users (id, username, email, password_hash, name, phone)
            VALUES (${id}, ${input.username}, ${input.email}, ${await hashPassword(input.password)}, ${input.name ?? null}, ${input.phone ?? null})`
        } catch (err) {
          const e = err as { code?: string; constraint?: string }
          if (e.code === '23505') {
            if (e.constraint?.includes('username')) throw new HttpError(409, 'That username is taken.', { username: 'That username is taken.' })
            throw new HttpError(409, 'An account with this email already exists.', { email: 'An account with this email already exists. Try signing in.' })
          }
          throw err
        }
        return signedIn(req, id, 201)
      }

      case 'signin': {
        const input = await body(req, signInSchema)
        const rows = (await sql`SELECT * FROM users WHERE username = ${input.identifier} OR email = ${input.identifier} LIMIT 1`) as UserRow[]
        const u = rows[0]
        const wrong = new HttpError(401, 'Wrong username or password.')
        if (!u) {
          // same work as a real check, so response time doesn't reveal which usernames exist
          await verifyPassword(input.password, await (dummyHash ??= hashPassword('not-a-real-password')))
          throw wrong
        }
        const lock = { failed_logins: u.failed_logins, locked_until: u.locked_until ? new Date(u.locked_until) : null }
        if (isLocked(lock)) throw new HttpError(423, `Too many wrong passwords. Try again in ${minutesLeft(lock.locked_until!)} minutes.`)
        if (!(await verifyPassword(input.password, u.password_hash))) {
          const next = afterFailedLogin(lock)
          await sql`UPDATE users SET failed_logins = ${next.failed_logins}, locked_until = ${next.locked_until} WHERE id = ${u.id}`
          if (next.locked_until) throw new HttpError(423, 'Too many wrong passwords. Your account is locked for 15 minutes.')
          throw wrong
        }
        await sql`UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ${u.id}`
        return signedIn(req, u.id)
      }

      case 'signout': {
        await endSession(req)
        return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie(isSecure(req)) })
      }

      case 'password': {
        const u = await requireUser(req)
        if (u.is_demo) throw new HttpError(403, DEMO_BLOCKED)
        const input = await body(req, changePasswordSchema)
        if (!(await verifyPassword(input.current, u.password_hash))) throw new HttpError(400, 'Your current password is wrong.', { current: 'Your current password is wrong.' })
        await sql`UPDATE users SET password_hash = ${await hashPassword(input.password)} WHERE id = ${u.id}`
        await endOtherSessions(u.id, req)
        return json({ ok: true })
      }

      case 'delete': {
        const u = await requireUser(req)
        if (u.is_demo) throw new HttpError(403, DEMO_BLOCKED)
        const input = await body(req, deleteSchema)
        if (!(await verifyPassword(input.password, u.password_hash))) throw new HttpError(400, 'That password is wrong.', { password: 'That password is wrong.' })
        // Orders, chats, persona, sessions and upload records go with the account (ON DELETE CASCADE);
        // reviews would otherwise stay up under the person's name, so delete those explicitly.
        // A shop's listings that other people bought must stay for their orders: they are paused and
        // the shop is detached from the account; listings nobody bought are deleted.
        const [shop] = (await sql`SELECT id FROM sellers WHERE user_id = ${u.id}`) as { id: string }[]
        const photos = (await sql`SELECT public_id, url FROM uploads WHERE user_id = ${u.id}`) as { public_id: string; url: string }[]
        await sql.transaction([
          sql`DELETE FROM orders WHERE user_id = ${u.id}`,
          sql`DELETE FROM reviews WHERE user_id = ${u.id}`,
          ...(shop
            ? [
                sql`DELETE FROM products p WHERE p.seller_id = ${shop.id} AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.product_id = p.id)`,
                sql`UPDATE products SET paused = true WHERE seller_id = ${shop.id}`,
                sql`UPDATE sellers SET user_id = NULL, logo = NULL, description = 'This shop has closed.' WHERE id = ${shop.id}`,
              ]
            : []),
          sql`DELETE FROM users WHERE id = ${u.id}`,
        ])
        // photos of kept listings stay so past orders still show them; everything else is deleted
        const kept = shop ? new Set(((await sql`SELECT unnest(image || images) AS url FROM products WHERE seller_id = ${shop.id}`) as { url: string }[]).map((r) => r.url)) : new Set<string>()
        await Promise.all(photos.filter((p) => !kept.has(p.url)).map((p) => destroy(p.public_id)))
        return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie(isSecure(req)) })
      }

      default:
        throw new HttpError(404, 'Not found')
    }
  })

async function signedIn(req: Request, userId: string, status = 200): Promise<Response> {
  const token = await createSession(userId)
  const rows = (await db()`SELECT * FROM users WHERE id = ${userId}`) as UserRow[]
  return json({ user: publicUser(rows[0]) }, status, { 'set-cookie': sessionCookie(token, isSecure(req)) })
}
