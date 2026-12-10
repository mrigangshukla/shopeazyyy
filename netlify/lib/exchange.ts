// Exchanges: swap a delivered item for another size or colour of the same product at the same
// price. Used by the order page (/api/orders/:id/exchange) and by Sylvie's exchange_item tool.
// The rules on *when* an item can be exchanged are in shared/policy.ts (canExchange).
import type { NeonQueryFunction } from '@neondatabase/serverless'
import { variantLabel } from '../../shared/shop.ts'

type Sql = NeonQueryFunction<false, false>

export interface ExchangeOption { variantId: string; label: string }

/** For each item, the other variants it can be swapped for: same product and price, in stock. */
export async function exchangeOptions(sql: Sql, itemIds: string[]): Promise<Map<string, ExchangeOption[]>> {
  const out = new Map<string, ExchangeOption[]>()
  if (!itemIds.length) return out
  const rows = (await sql`SELECT i.id AS item_id, v.id, v.color, v.size, v.option
    FROM order_items i JOIN variants cur ON cur.id = i.variant_id
    JOIN variants v ON v.product_id = i.product_id AND v.id <> i.variant_id AND v.price_delta = cur.price_delta
    JOIN products p ON p.id = i.product_id
    WHERE i.id = ANY(${itemIds}) AND NOT v.retired AND p.listed AND v.stock >= i.qty
    ORDER BY i.id, v.id`) as { item_id: string; id: string; color: string | null; size: string | null; option: string | null }[]
  for (const r of rows) {
    const list = out.get(r.item_id) ?? []
    list.push({ variantId: r.id, label: variantLabel(r) })
    out.set(r.item_id, list)
  }
  return out
}

export class ExchangeError extends Error {}

/** Starts the exchange and reserves the new variant. Check canExchange first. Returns its label. */
export async function requestExchange(sql: Sql, itemId: string, variantId: string, reason: string): Promise<string> {
  const option = (await exchangeOptions(sql, [itemId])).get(itemId)?.find((o) => o.variantId === variantId)
  if (!option) throw new ExchangeError('That size or colour is not available for an exchange (it must be the same product and price, and in stock).')
  const [{ result }] = (await sql`SELECT request_exchange(${itemId}, ${variantId}, ${option.label}, ${reason}) AS result`) as { result: string }[]
  if (result === 'not_active') throw new ExchangeError('A return, exchange or cancellation for this item has already started.')
  if (result === 'sold_out') throw new ExchangeError(`${option.label} just sold out. Pick another option.`)
  return option.label
}
