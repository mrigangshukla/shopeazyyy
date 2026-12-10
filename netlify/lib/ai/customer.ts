// What Sylvie is told about the person she's talking to: their persona, recent chats, open
// tickets and wallet (signed in), or only the orders they've proved are theirs (guest).
// Used by /api/chat and by the evals, so both build the same system prompt.
import type { PersonaData } from '../../../shared/seed/generate.ts'
import { db } from '../db.ts'
import type { UserRow } from '../session.ts'
import type { CustomerContext } from './context.ts'
import { ist } from './tools.ts'

export async function loadCustomer(user: UserRow | null, c: { id: string; verified_orders: string[] }): Promise<{ customer: CustomerContext; persona: PersonaData | null }> {
  if (!user) {
    return { persona: null, customer: { name: null, signedIn: false, verifiedOrders: c.verified_orders, persona: null, recent: [], openTickets: [], walletBalance: null } }
  }
  const sql = db()
  const [personas, recent, tickets] = (await sql.transaction([
    sql`SELECT data FROM personas WHERE user_id = ${user.id}`,
    sql`SELECT channel, coalesce(summary, topic) AS summary, started_at FROM conversations
        WHERE user_id = ${user.id} AND id <> ${c.id} AND coalesce(summary, topic) IS NOT NULL ORDER BY started_at DESC LIMIT 3`,
    sql`SELECT id, subject, status FROM tickets WHERE user_id = ${user.id} AND status <> 'closed' ORDER BY created_at DESC LIMIT 5`,
  ])) as [{ data: PersonaData }[], { channel: string; summary: string; started_at: string }[], { id: string; subject: string; status: string }[]]
  const persona = personas[0]?.data ?? null
  return {
    persona,
    customer: {
      name: user.name, signedIn: true, verifiedOrders: c.verified_orders, persona, walletBalance: user.wallet_balance,
      recent: recent.map((r) => ({ when: ist(r.started_at), channel: r.channel, summary: r.summary })),
      openTickets: tickets,
    },
  }
}
