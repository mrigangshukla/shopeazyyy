// Rules for the /admin pages that don't need the database (so they can be unit-tested).
import { orderStatus, type OrderTimes } from './orders.ts'

export const ADMIN_COOKIE = 'sez_admin'
export const ADMIN_SESSION_HOURS = 12
/** Wrong passwords from one IP within LOCK_MINUTES before it is locked out for LOCK_MINUTES. */
export const ADMIN_MAX_FAILS = 5
export const ADMIN_LOCK_MINUTES = 15

/** pr***@gmail.com: admins see enough to recognise a customer, not their address. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split('@')
  if (!domain) return '***'
  return `${name.slice(0, Math.min(2, name.length))}***@${domain}`
}

/**
 * New timestamps that move an order to its next step now (placed → shipped → out for delivery →
 * delivered), keeping the demo's gaps for the steps after it. null when there is nothing to do.
 */
export function advanceTimes(o: OrderTimes, now = new Date()): Omit<OrderTimes, 'placed_at' | 'cancelled_at'> | null {
  const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
  switch (orderStatus(o, now)) {
    case 'placed': return { shipped_at: now, out_for_delivery_at: at(3), delivered_at: at(8) }
    case 'shipped': return { shipped_at: o.shipped_at, out_for_delivery_at: now, delivered_at: at(5) }
    case 'out_for_delivery': return { shipped_at: o.shipped_at, out_for_delivery_at: o.out_for_delivery_at, delivered_at: now }
    default: return null
  }
}
