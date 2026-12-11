// What shared/opener.ts needs for one signed-in customer: their payments of the last 30 minutes,
// refunds still on their way, and orders out for delivery right now.
import type { NeonQueryFunction } from '@neondatabase/serverless'
import { chooseOpener, type Opener, type OpenerFacts } from '../../shared/opener.ts'

export async function loadOpener(sql: NeonQueryFunction<false, false>, userId: string): Promise<Opener | null> {
  const [payments, refunds, arriving] = (await sql.transaction([
    // settled: they paid successfully afterwards (a retry starts a new hold, so any later success counts)
    sql`SELECT a.status, a.amount, EXISTS (SELECT 1 FROM payment_attempts b WHERE b.user_id = a.user_id AND b.status = 'success' AND b.created_at > a.created_at) AS settled
        FROM payment_attempts a WHERE a.user_id = ${userId} AND a.created_at > now() - interval '30 minutes' ORDER BY a.created_at DESC LIMIT 5`,
    sql`SELECT r.order_id, r.amount, r.method FROM refunds r JOIN orders o ON o.id = r.order_id
        WHERE o.user_id = ${userId} AND r.status = 'pending' AND r.created_at > now() - interval '7 days' ORDER BY r.created_at DESC LIMIT 3`,
    sql`SELECT id FROM orders WHERE user_id = ${userId} AND cancelled_at IS NULL AND out_for_delivery_at <= now() AND delivered_at > now() ORDER BY delivered_at LIMIT 3`,
  ])) as [OpenerFacts['payments'], { order_id: string; amount: number; method: string }[], { id: string }[]]
  return chooseOpener({
    payments,
    refunds: refunds.map((r) => ({ order_id: r.order_id, amount: r.amount, to: r.method === 'wallet' ? 'wallet' : 'original' })),
    arrivingToday: arriving.map((o) => o.id),
  })
}
