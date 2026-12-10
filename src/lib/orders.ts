// Order shapes from /api/orders and the words the pages use for their states.
import type { PaymentMethod } from '../../shared/shop.ts'

export type OrderStatus = 'placed' | 'shipped' | 'out_for_delivery' | 'delivered' | 'cancelled'

export interface OrderItem {
  id: string; name: string; variantLabel: string; qty: number; unitPrice: number; status: string; slug: string; image: string; sellerName: string
  /** The size/colour it is being (or was) exchanged for. */
  exchangeLabel: string | null
  /** null: can't be exchanged now; []: allowed, but nothing else in stock at this price. */
  exchangeOptions: { variantId: string; label: string }[] | null
}
export interface Refund { id: string; itemId: string | null; amount: number; method: 'original' | 'wallet'; status: 'pending' | 'processed'; reason: string; createdAt: string }

export interface OrderData {
  id: string; status: OrderStatus; total: number; subtotal: number; deliveryFee: number
  paymentMethod: PaymentMethod; paymentStatus: string; courier: string; trackingNumber: string; address: Record<string, string>; placedAt: string; cancelledAt: string | null
  timeline: { step: string; label: string; at: string; done: boolean }[]
  items: OrderItem[]
  refunds: Refund[]
}

/** A row of the "My orders" list. */
export type OrderSummary = Omit<OrderData, 'items' | 'refunds'> & { items: { name: string; image: string; qty: number }[] }

export const STATUS_TEXT: Record<OrderStatus, string> = {
  placed: 'Order placed',
  shipped: 'On its way',
  out_for_delivery: 'Out for delivery today',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

/** Item states other than 'active', as shown next to the item. */
export const ITEM_STATUS_TEXT: Record<string, string> = {
  cancelled: 'Cancelled',
  return_requested: 'Return requested: pickup soon',
  returned: 'Returned',
  exchange_requested: 'Exchange requested',
  exchanged: 'Exchanged',
}

export const time = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
export const date = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
