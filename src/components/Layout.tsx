import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import { useAuth } from '../auth/context.ts'

const NAV = [
  { to: '/', label: 'Home' },
  { to: '/shop', label: 'Shop' },
]

export function Layout() {
  const { user, loading } = useAuth()
  const [open, setOpen] = useState(false)

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-ink focus:px-3 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="font-display text-2xl tracking-tight">
            ShopEazyyy
          </Link>
          <nav className="hidden items-center gap-8 text-sm sm:flex" aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end className={({ isActive }) => (isActive ? 'font-medium text-ink' : 'text-neutral-600 hover:text-ink')}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-sm">
            {loading ? (
              <span className="h-9 w-20" aria-hidden />
            ) : user ? (
              <Link to="/account" className="flex items-center gap-2 rounded-full border border-neutral-300 py-1 pl-1 pr-3 hover:border-ink">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-xs font-medium uppercase text-paper">{(user.name ?? user.username).charAt(0)}</span>
                <span className="max-w-28 truncate">{user.name?.split(' ')[0] ?? user.username}</span>
              </Link>
            ) : (
              <>
                <Link to="/signin" className="hidden text-neutral-700 hover:text-ink sm:inline">
                  Sign in
                </Link>
                <Link to="/signup" className="rounded-full bg-ink px-4 py-2 font-medium text-paper hover:bg-charcoal">
                  Sign up
                </Link>
              </>
            )}
            <button className="p-2 sm:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Menu">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-neutral-200 px-4 py-3 sm:hidden" aria-label="Mobile">
            {[...NAV, ...(user ? [] : [{ to: '/signin', label: 'Sign in' }])].map((n) => (
              <Link key={n.to} to={n.to} onClick={() => setOpen(false)} className="block py-2 text-neutral-700">
                {n.label}
              </Link>
            ))}
          </nav>
        )}
      </header>

      <main id="main" className="flex-1">
        <Outlet />
      </main>

      <footer className="bg-ink text-neutral-400">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-10 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            <span className="font-display text-lg text-paper">ShopEazyyy</span> · A portfolio demo. All products, people and orders are fake.
          </p>
          <nav className="flex gap-6" aria-label="Footer">
            <Link to="/privacy" className="hover:text-paper">
              Privacy
            </Link>
            <a href="https://github.com/mrigangshukla/shopeazyyy" className="hover:text-paper">
              Source code
            </a>
          </nav>
        </div>
      </footer>
    </div>
  )
}
