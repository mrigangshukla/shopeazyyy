// Runs once after the tests (and before them, for a run that crashed): puts the journey product's
// stock back, and deletes the throwaway shopper (orders, holds, cart, wishlist, chats and sessions go
// with it, ON DELETE CASCADE), the admin session and the demo sign-in sessions the tests made.
import { existsSync } from 'node:fs'
import { devClient, E2E_USER, readState, sha256, STATE_FILE } from './db.ts'

export async function cleanUp() {
  const state = existsSync(STATE_FILE) ? readState() : null
  const c = devClient()
  await c.connect()
  try {
    await c.query('BEGIN')
    if (state) {
      await c.query('UPDATE variants SET stock = $2 WHERE id = $1', [state.product.variantId, state.product.stock])
      await c.query('DELETE FROM admin_sessions WHERE token_hash = $1', [sha256(state.adminToken)])
      await c.query(`DELETE FROM sessions s USING users u WHERE u.id = s.user_id AND u.is_demo AND s.created_at >= $1`, [state.startedAt])
    }
    await c.query('DELETE FROM orders WHERE user_id = $1', [E2E_USER.id])
    await c.query('DELETE FROM users WHERE id = $1', [E2E_USER.id])
    await c.query('COMMIT')
  } catch (err) {
    await c.query('ROLLBACK')
    throw err
  } finally {
    await c.end()
  }
}

export default cleanUp
