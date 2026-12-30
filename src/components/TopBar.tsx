import { useState } from 'react'
import { Link } from 'react-router'
import { FREE_DELIVERY_THRESHOLD } from '../../shared/orders.ts'
import { useAuth } from '../auth/context.ts'

const KEY = 'sez-topbar-closed'
const wasClosed = () => {
  try {
    return sessionStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** The black bar above the header. Closing it lasts until the browser tab is closed. */
export function TopBar() {
  const { user, loading } = useAuth()
  const [closed, setClosed] = useState(wasClosed)
  if (closed) return null
  const close = () => {
    setClosed(true)
    try {
      sessionStorage.setItem(KEY, '1')
    } catch {
      // private browsing: it simply comes back on the next page load
    }
  }
  return (
    <aside aria-label="Announcement" className="relative flex min-h-10 items-center justify-center bg-ink px-12 py-2 text-center text-sm text-paper print:hidden">
      {/* the bar keeps its height while we find out who's here, so the page doesn't jump */}
      {!loading &&
        (user ? (
          <p>Free delivery on orders over ₹{FREE_DELIVERY_THRESHOLD}</p>
        ) : (
          <p>
            New here?{' '}
            <Link to="/signin" className="font-medium underline underline-offset-4">
              Try a demo account
            </Link>
          </p>
        ))}
      <button onClick={close} aria-label="Close announcement" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-2 hover:bg-white/15 sm:right-6">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </aside>
  )
}
