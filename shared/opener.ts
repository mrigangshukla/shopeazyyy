// Sylvie's first words when a signed-in customer opens an empty chat right after something
// happened to them: a payment that failed, a refund on its way, an order arriving today. Made from
// a template (no AI request), with one question they can tap to ask her about it.

import { FAILED_PAYMENT_REFUND_DAYS } from './policy.ts'

export interface OpenerFacts {
  /** Payments in the last 30 minutes, newest first. `settled`: a later payment for the same cart succeeded. */
  payments: { status: 'success' | 'declined' | 'failed_deducted'; amount: number; settled: boolean }[]
  /** Refunds not yet processed, newest first. */
  refunds: { order_id: string; amount: number; to: 'original' | 'wallet' }[]
  /** Orders out for delivery right now. */
  arrivingToday: string[]
}

export interface Opener {
  /** Why it's shown (also keeps it from showing twice for the same thing in one browser session). */
  key: string
  text: string
  /** The question the customer can tap to send. */
  ask: string
}

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`

export function chooseOpener(f: OpenerFacts): Opener | null {
  const failed = f.payments.find((p) => p.status !== 'success' && !p.settled)
  if (failed?.status === 'failed_deducted')
    return {
      key: `pay-${failed.amount}`,
      text: `I saw your payment of ${rupees(failed.amount)} failed after the money left your account. Don't worry: it's refunded automatically within ${FAILED_PAYMENT_REFUND_DAYS} working days, and your items are back in your cart.`,
      ask: 'When will I get the money from my failed payment?',
    }
  if (failed?.status === 'declined')
    return {
      key: `declined-${failed.amount}`,
      text: `Your payment of ${rupees(failed.amount)} was declined, so no money was taken. Your items are still in your cart if you'd like to try again, maybe with another method.`,
      ask: 'Why was my payment declined?',
    }
  const refund = f.refunds[0]
  if (refund)
    return {
      key: `refund-${refund.order_id}`,
      text: `Your refund of ${rupees(refund.amount)} for order ${refund.order_id} is on its way to your ${refund.to === 'wallet' ? 'ShopEazyyy wallet' : 'original payment method'}.`,
      ask: `When will my refund for ${refund.order_id} arrive?`,
    }
  const today = f.arrivingToday[0]
  if (today)
    return {
      key: `arriving-${today}`,
      text: `Good news: your order ${today} is out for delivery and should reach you today.`,
      ask: `Where exactly is my order ${today}?`,
    }
  return null
}
