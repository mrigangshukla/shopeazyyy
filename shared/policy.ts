// Store policies: what a customer can cancel or return, and where refunds go. Sylvie's tools and
// the order pages both use these, so the rules live in one place.
import { orderStatus, type OrderTimes } from './orders.ts'

export const RETURN_DAYS = 7
/** Working days for a UPI or card refund to reach the customer. */
export const REFUND_DAYS = '3–5'
/** Working days for money taken by a failed payment to come back (automatic). */
export const FAILED_PAYMENT_REFUND_DAYS = '2–3'
/** Minutes until a requested return is picked up (fast demo timeline; see settle_returns()). */
export const RETURN_PICKUP_MINUTES = 3

export interface ItemFacts {
  status: string            // order_items.status
  returnable: boolean       // the item's category allows returns
}

export type Verdict = { ok: true } | { ok: false; reason: string }

/** Items can be cancelled until the order ships. */
export function canCancel(order: OrderTimes, item: ItemFacts, now = new Date()): Verdict {
  const s = orderStatus(order, now)
  if (s === 'cancelled' || item.status === 'cancelled') return { ok: false, reason: 'Already cancelled.' }
  if (item.status !== 'active') return { ok: false, reason: 'This item is already being returned or exchanged.' }
  if (s !== 'placed') return { ok: false, reason: 'It has already shipped, so it can no longer be cancelled. Once it arrives it can be returned (if the category allows returns).' }
  return { ok: true }
}

/** Items can be returned within 7 days of delivery, except Books and Beauty. */
export function canReturn(order: OrderTimes, item: ItemFacts, now = new Date()): Verdict {
  const s = orderStatus(order, now)
  if (s === 'cancelled' || item.status === 'cancelled') return { ok: false, reason: 'This item was cancelled.' }
  if (item.status === 'return_requested') return { ok: false, reason: 'A return is already in progress.' }
  if (item.status === 'returned') return { ok: false, reason: 'Already returned.' }
  if (item.status !== 'active') return { ok: false, reason: 'This item is already being exchanged.' }
  if (!item.returnable) return { ok: false, reason: 'Books and Beauty items cannot be returned.' }
  if (s !== 'delivered') return { ok: false, reason: 'It has not been delivered yet. Before it ships it can be cancelled instead.' }
  const deadline = returnDeadline(order)
  if (now > deadline) return { ok: false, reason: `The ${RETURN_DAYS}-day return window closed on ${deadline.toDateString()}.` }
  return { ok: true }
}

/**
 * Exchanges (another size or colour of the same product, at the same price) follow the return
 * rules: delivered, within 7 days, not Books or Beauty, and nothing else already started.
 */
export function canExchange(order: OrderTimes, item: ItemFacts, now = new Date()): Verdict {
  if (item.status === 'exchange_requested') return { ok: false, reason: 'An exchange is already in progress.' }
  if (item.status === 'exchanged') return { ok: false, reason: 'Already exchanged once.' }
  const v = canReturn(order, item, now)
  if (v.ok) return v
  return { ok: false, reason: v.reason.replace('cannot be returned', 'cannot be exchanged').replace('return window', 'exchange window').replace('A return is already in progress.', 'A return is already in progress, so it cannot also be exchanged.') }
}

export const returnDeadline = (order: Pick<OrderTimes, 'delivered_at'>) => new Date(order.delivered_at.getTime() + RETURN_DAYS * 86_400_000)

export type RefundRoute = 'original' | 'wallet' | 'none'

/**
 * Where money goes back. Prepaid (UPI/card) refunds go to the original method. Cash on delivery
 * is only paid on delivery: cancelling before then refunds nothing, and a return goes to the
 * store wallet.
 */
export function refundRoute(paymentMethod: string, delivered: boolean): RefundRoute {
  if (paymentMethod !== 'cod') return 'original'
  return delivered ? 'wallet' : 'none'
}

/** Words Sylvie (and the order page) can use for a refund route. */
export function refundWords(route: RefundRoute, method: string): string {
  if (route === 'none') return 'Nothing to refund: cash on delivery is only paid when the order arrives.'
  if (route === 'wallet') return 'Refunded to your ShopEazyyy wallet; the balance shows in your account.'
  return `Refunded to your original payment method (${method === 'card' ? 'card' : 'UPI'}), usually within ${REFUND_DAYS} working days.`
}
