// Runs once before the tests: removes leftovers of an earlier run, creates a throwaway signed-in
// shopper (with a saved address) and an admin session directly in the dev database, and picks a
// cheap in-stock product for the checkout journey. Nobody types a password.
import { mkdirSync, writeFileSync } from 'node:fs'
import { hashPassword } from '../shared/auth/password.ts'
import { ADMIN_COOKIE } from '../shared/admin.ts'
import { SESSION_COOKIE } from '../shared/auth/rules.ts'
import { AUTH_DIR, devClient, E2E_CHAT, E2E_USER, newToken, sha256, STATE_FILE, type E2EState } from './db.ts'
import { cleanUp } from './teardown.ts'

const BASE = 'http://localhost:5198'

const storage = (name: string, value: string) => ({
  cookies: [{ name, value, domain: 'localhost', path: '/', expires: Math.floor(Date.now() / 1000) + 86_400, httpOnly: true, secure: false, sameSite: 'Lax' as const }],
  origins: [{ origin: BASE, localStorage: [] }],
})

export default async function setup() {
  await cleanUp() // an earlier run that crashed
  const c = devClient()
  await c.connect()
  try {
    const startedAt = new Date().toISOString()
    const u = E2E_USER
    await c.query(
      `INSERT INTO users (id, username, email, password_hash, name, email_verified_at) VALUES ($1, $2, $3, $4, $5, now())`,
      [u.id, u.username, u.email, await hashPassword(newToken()), u.name],
    )
    await c.query(
      `INSERT INTO addresses (id, user_id, full_name, phone, line1, city, state, pincode, is_default)
       VALUES ('AE2E', $1, $2, '+91 98765 43210', '12 Test Lane', 'Mumbai', 'Maharashtra', '400001', true)`,
      [u.id, u.name],
    )
    // a chat from a minute ago, for the live takeover journey (no AI involved)
    await c.query(`INSERT INTO conversations (id, user_id, channel, topic, started_at, updated_at) VALUES ($1, $2, 'chat', 'My earbuds crackle', now() - interval '1 minute', now())`, [E2E_CHAT, u.id])
    await c.query(
      `INSERT INTO messages (conversation_id, role, content, created_at) VALUES
         ($1, 'customer', 'My earbuds crackle in the left ear.', now() - interval '1 minute'),
         ($1, 'sylvie', 'Sorry about that! I can start a return or raise it with the team.', now() - interval '50 seconds')`,
      [E2E_CHAT],
    )
    const userToken = newToken()
    await c.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '1 day')`, [sha256(userToken), u.id])
    const adminToken = newToken()
    await c.query(`INSERT INTO admin_sessions (token_hash, expires_at) VALUES ($1, now() + interval '1 day')`, [sha256(adminToken)])

    // one listed product with a single variant and stock to spare; teardown puts its stock back
    const { rows } = await c.query(
      `SELECT p.slug, p.name, min(v.id) AS "variantId", min(v.stock)::int AS stock
       FROM products p JOIN variants v ON v.product_id = p.id
       WHERE p.listed AND NOT p.paused
       GROUP BY p.id HAVING count(*) = 1 AND min(v.stock) >= 5
       ORDER BY p.price, p.id LIMIT 1`,
    )
    if (!rows[0]) throw new Error('No single-variant product with stock on dev: reseed the dev branch')

    mkdirSync(AUTH_DIR, { recursive: true })
    writeFileSync(`${AUTH_DIR}/user.json`, JSON.stringify(storage(SESSION_COOKIE, userToken)))
    writeFileSync(`${AUTH_DIR}/admin.json`, JSON.stringify(storage(ADMIN_COOKIE, adminToken)))
    const state: E2EState = { startedAt, product: rows[0], adminToken }
    writeFileSync(STATE_FILE, JSON.stringify(state, null, 2))
  } finally {
    await c.end()
  }
}
