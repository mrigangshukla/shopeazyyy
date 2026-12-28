// The notification bell (signed in only): replies from the team on a ticket, and wishlist alerts
// (back in stock, price drop). Checks once a minute
// while the tab is visible; opening the list marks everything read.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../lib/api.ts'
import { time } from '../lib/orders.ts'

interface Item { id: number; kind: string; title: string; link: string | null; read: boolean; at: string }
interface Feed { unread: number; items: Item[] }

export function Bell() {
  const [feed, setFeed] = useState<Feed>({ unread: 0, items: [] })
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  const load = useCallback(() => {
    if (document.visibilityState !== 'visible') return
    api<Feed>('notifications').then(setFeed, () => {})
  }, [])

  useEffect(() => {
    const first = setTimeout(load, 0)
    const timer = setInterval(load, 60_000)
    document.addEventListener('visibilitychange', load)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [load])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  // Remember what was unread when the list opened, so it still shows after being marked read.
  const [unreadIds, setUnreadIds] = useState<Set<number>>(new Set())
  function onToggle() {
    if (!open) {
      setUnreadIds(new Set(feed.items.filter((i) => !i.read).map((i) => i.id)))
      if (feed.unread > 0) api<Feed>('notifications/read', { method: 'POST' }).then(setFeed, () => {})
    }
    setOpen(!open)
  }

  return (
    <div ref={box} className="relative">
      <button onClick={onToggle} aria-expanded={open} aria-label={feed.unread ? `Notifications, ${feed.unread} new` : 'Notifications'} className="relative rounded-full p-2 hover:bg-mist">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
          <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
        {feed.unread > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-saffron px-1 text-[11px] font-semibold text-ink">{feed.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-[20px] border border-neutral-200 bg-paper p-2 shadow-lg">
          <p className="px-2 py-1 text-xs font-medium uppercase tracking-wide text-neutral-500">Notifications</p>
          {feed.items.length === 0 ? (
            <p className="px-2 py-4 text-sm text-neutral-500">Nothing yet. Replies to your tickets and news about your wishlist show up here.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {feed.items.map((n) => (
                <li key={n.id}>
                  <Link to={n.link ?? '/tickets'} onClick={() => setOpen(false)} className="flex gap-2 rounded-xl px-2 py-2 text-sm hover:bg-mist">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${unreadIds.has(n.id) ? 'bg-saffron' : 'bg-transparent'}`} aria-hidden />
                    <span>
                      <span className="block">{n.title}</span>
                      <span className="block text-xs text-neutral-500">{time(n.at)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
