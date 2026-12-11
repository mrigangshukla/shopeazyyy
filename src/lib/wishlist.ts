// Which products the signed-in customer has saved, shared by every heart on the page. Loaded once
// per signed-in user; a tap updates at once and the server's answer then replaces the list.
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { WishItem, Wishlist } from '../../shared/wishlist.ts'
import { useAuth } from '../auth/context.ts'
import { api } from './api.ts'

interface State { userId: string | null; items: WishItem[] | null; ids: Set<string> }
let state: State = { userId: null, items: null, ids: new Set() }
const listeners = new Set<() => void>()
const set = (s: Partial<State>) => {
  state = { ...state, ...s }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const fromItems = (userId: string, items: WishItem[]) => set({ userId, items, ids: new Set(items.map((i) => i.id)) })

let loading: string | null = null
function load(userId: string) {
  if (loading === userId) return
  loading = userId
  api<Wishlist>('wishlist').then((w) => { if (state.userId === userId) fromItems(userId, w.items) }, () => {}).finally(() => { loading = null })
}

/** Fetches the list again (after Sylvie saved something). */
export function reloadWishlist() {
  if (state.userId) load(state.userId)
}

export function useWishlist() {
  const { user } = useAuth()
  const s = useSyncExternalStore(subscribe, () => state)
  const userId = user?.id ?? null
  useEffect(() => {
    if (state.userId !== userId) set({ userId, items: null, ids: new Set() })
    if (userId && state.items === null) load(userId)
  }, [userId])

  /** Saves or removes a product (id). Returns false when signed out: the caller sends them to sign in. */
  const toggle = useCallback(async (productId: string): Promise<boolean> => {
    if (!userId) return false
    const saved = state.ids.has(productId)
    const ids = new Set(state.ids)
    if (saved) ids.delete(productId)
    else ids.add(productId)
    set({ ids })
    try {
      const w = await api<Wishlist>(`wishlist/${encodeURIComponent(productId)}`, { method: saved ? 'DELETE' : 'PUT' })
      fromItems(userId, w.items)
    } catch {
      load(userId) // put the hearts back the way the server has them
    }
    return true
  }, [userId])

  return { signedIn: Boolean(userId), items: s.userId === userId ? s.items : null, has: (id: string) => s.userId === userId && s.ids.has(id), toggle }
}
