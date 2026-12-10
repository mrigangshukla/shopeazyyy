// Scheduled at 21:30 UTC (03:00 IST): puts the shared demo accounts and seed-shop stock back to
// their starting state (see netlify/lib/demo-reset.ts). Netlify runs it; it has no public URL.
import type { Config } from '@netlify/functions'
import { db } from '../lib/db.ts'
import { resetDemoAccounts } from '../lib/demo-reset.ts'

export const config: Config = { schedule: '30 21 * * *' }

export default async (): Promise<Response> => {
  const r = await resetDemoAccounts(db())
  console.log(`nightly-reset: ${r.accounts.join(', ')} reset (${r.orders} orders, ${r.conversations} chats, ${r.photosDeleted} photos deleted); ${r.restocked} variants restocked`)
  return new Response(null, { status: 204 })
}
