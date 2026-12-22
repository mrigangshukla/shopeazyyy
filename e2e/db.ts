// Database access for the end-to-end tests: the DEV branch only. Loads the dev settings first so
// they win (process.loadEnvFile never overrides a variable that is already set), then refuses to go
// on unless the connection is exactly the one in .env.dev.local.
import { existsSync, readFileSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { connect } from '../scripts/db.ts'

for (const f of ['.env.dev.local', '.env.local', '.env']) if (existsSync(f)) process.loadEnvFile(f)

export function devClient() {
  const dev = existsSync('.env.dev.local') ? readFileSync('.env.dev.local', 'utf8').match(/^DATABASE_URL_UNPOOLED=(.+)$/m)?.[1] : undefined
  if (!dev || process.env.DATABASE_URL_UNPOOLED !== dev) throw new Error('Refusing to run the e2e tests: not pointed at the dev branch (.env.dev.local)')
  return connect()
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
export const newToken = () => randomBytes(32).toString('base64url')

/** Shared between setup, the tests and teardown. */
export const AUTH_DIR = 'e2e/.auth'
export const STATE_FILE = `${AUTH_DIR}/state.json`
export const E2E_CHAT = 'CVe2elive'
export const E2E_USER = { id: 'UE2E', username: 'e2e-shopper', email: 'e2e-shopper@example.test', name: 'Test Shopper' }

export type E2EState = {
  startedAt: string
  product: { slug: string; name: string; variantId: string; stock: number }
  adminToken: string
}

export const readState = (): E2EState => JSON.parse(readFileSync(STATE_FILE, 'utf8')) as E2EState
