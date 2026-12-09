export type OrderStatus = 'placed' | 'shipped' | 'out_for_delivery' | 'delivered' | 'cancelled'

export interface OrderTimes {
  placed_at: Date
  shipped_at: Date
  out_for_delivery_at: Date
  delivered_at: Date
  cancelled_at: Date | null
}

/** Order status is derived from its planned timestamps, so orders advance without a cron job. */
export function orderStatus(o: OrderTimes, now: Date = new Date()): OrderStatus {
  if (o.cancelled_at && o.cancelled_at <= now) return 'cancelled'
  if (now >= o.delivered_at) return 'delivered'
  if (now >= o.out_for_delivery_at) return 'out_for_delivery'
  if (now >= o.shipped_at) return 'shipped'
  return 'placed'
}

/** Fast demo timeline for new orders: shipped after 2 min, out for delivery at 5, delivered at 10. */
export function fastTimeline(placedAt: Date): Omit<OrderTimes, 'cancelled_at'> {
  const at = (minutes: number) => new Date(placedAt.getTime() + minutes * 60_000)
  return { placed_at: placedAt, shipped_at: at(2), out_for_delivery_at: at(5), delivered_at: at(10) }
}

export const FREE_DELIVERY_THRESHOLD = 499
export const DELIVERY_FEE = 49

export function deliveryFee(subtotal: number): number {
  return subtotal > FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE
}
