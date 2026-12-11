// Wishlist: products a signed-in customer saved for later. The bell tells them when one comes back
// in stock or gets cheaper than when they saved it (triggers in db/migrations/014_wishlist.sql).
import type { ProductCard } from './shop.ts'

export const MAX_WISHLIST = 100

export interface WishItem extends ProductCard { priceAtAdd: number; addedAt: string }
export interface Wishlist { items: WishItem[] }

/** A short line under a saved product: what changed since it was saved. */
export function wishNote(w: Pick<WishItem, 'price' | 'priceAtAdd' | 'inStock'>): string | null {
  if (!w.inStock) return "Sold out. We'll tell you in the bell when it's back."
  if (w.price < w.priceAtAdd) return `₹${(w.priceAtAdd - w.price).toLocaleString('en-IN')} cheaper than when you saved it`
  return null
}
