import { createContext, useContext } from 'react'
import type { CartLine } from '../../shared/shop.ts'

export interface CartState {
  lines: CartLine[]
  /** true until the cart has loaded once */
  loading: boolean
  open: boolean
  setOpen: (open: boolean) => void
  /** Adds qty to whatever is already in the cart. */
  add: (variantId: string, qty?: number) => Promise<void>
  setQty: (variantId: string, qty: number) => Promise<void>
  remove: (variantId: string) => Promise<void>
  refresh: () => Promise<void>
  error: string | null
}

export const CartContext = createContext<CartState | null>(null)

export function useCart(): CartState {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>')
  return ctx
}
