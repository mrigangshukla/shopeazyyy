// The products a shopper picked to compare ("Compare" on a product page), kept in this browser
// across pages and tabs. At most MAX_COMPARE; adding one more drops the oldest.
import { useSyncExternalStore } from 'react'
import { MAX_COMPARE } from '../../shared/compare.ts'

const KEY = 'sez_compare'
const listeners = new Set<() => void>()
let cache: { raw: string | null; ids: string[] } = { raw: null, ids: [] }

function read(): string[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    // storage blocked: the list just doesn't persist
  }
  if (raw === cache.raw) return cache.ids
  let ids: string[] = []
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]')
    if (Array.isArray(parsed)) ids = parsed.filter((x): x is string => typeof x === 'string').slice(-MAX_COMPARE)
  } catch {
    ids = []
  }
  cache = { raw, ids }
  return ids
}

function write(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids))
  } catch {
    // ignore
  }
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  window.addEventListener('storage', l)
  return () => {
    listeners.delete(l)
    window.removeEventListener('storage', l)
  }
}

export const compareList = {
  toggle(id: string) {
    const ids = read()
    write(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-MAX_COMPARE))
  },
  remove(id: string) {
    write(read().filter((x) => x !== id))
  },
  clear() {
    write([])
  },
}

export function useCompareList(): string[] {
  return useSyncExternalStore(subscribe, read, () => [])
}
