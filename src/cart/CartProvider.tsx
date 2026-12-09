import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { MAX_QTY, type CartLine } from '../../shared/shop.ts'
import { useAuth } from '../auth/context.ts'
import { api, ApiError } from '../lib/api.ts'
import { CartContext } from './context.ts'

const KEY = 'sez_cart'
type Stored = { variantId: string; qty: number }[]

const readGuest = (): Stored => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x?.variantId === 'string' && Number.isInteger(x?.qty)) : []
  } catch {
    return []
  }
}
const writeGuest = (items: Stored) => localStorage.setItem(KEY, JSON.stringify(items))

/**
 * Guests keep their cart in localStorage; signed-in shoppers keep it on the server.
 * On sign-in the guest cart is merged into the saved one and cleared from the browser.
 */
export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth()
  const [lines, setLines] = useState<CartLine[]>([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const userId = user?.id ?? null
  const lastUser = useRef<string | null | undefined>(undefined)

  const guestLines = useCallback(async (items: Stored) => {
    if (!items.length) return []
    return (await api<{ lines: CartLine[] }>('cart/preview', { body: { items } })).lines
  }, [])

  const refresh = useCallback(async () => {
    try {
      setLines(userId ? (await api<{ lines: CartLine[] }>('cart')).lines : await guestLines(readGuest()))
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load your cart')
    } finally {
      setLoading(false)
    }
  }, [userId, guestLines])

  useEffect(() => {
    if (authLoading || lastUser.current === userId) return
    lastUser.current = userId
    const guest = readGuest()
    if (userId && guest.length) {
      api<{ lines: CartLine[] }>('cart/merge', { body: { items: guest } })
        .then((r) => {
          localStorage.removeItem(KEY)
          setLines(r.lines)
        })
        .catch(() => refresh())
        .finally(() => setLoading(false))
    } else {
      refresh()
    }
  }, [authLoading, userId, refresh])

  const setQty = useCallback(
    async (variantId: string, qty: number) => {
      setError(null)
      const q = Math.max(0, Math.min(MAX_QTY, qty))
      try {
        if (userId) {
          setLines((await api<{ lines: CartLine[] }>('cart/set', { body: { variantId, qty: q } })).lines)
        } else {
          const items = readGuest().filter((i) => i.variantId !== variantId)
          if (q > 0) items.push({ variantId, qty: q })
          writeGuest(items)
          setLines(await guestLines(items))
        }
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Could not update your cart')
        throw err
      }
    },
    [userId, guestLines],
  )

  const add = useCallback(
    async (variantId: string, qty = 1) => {
      const current = lines.find((l) => l.variantId === variantId)?.qty ?? 0
      await setQty(variantId, current + qty)
      setOpen(true)
    },
    [lines, setQty],
  )

  const remove = useCallback((variantId: string) => setQty(variantId, 0), [setQty])

  const value = useMemo(() => ({ lines, loading, open, setOpen, add, setQty, remove, refresh, error }), [lines, loading, open, add, setQty, remove, refresh, error])
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
