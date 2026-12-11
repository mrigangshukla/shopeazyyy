import { Suspense, useState, type FormEvent } from 'react'
import { sized } from '../../shared/images.ts'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { PhotoButton } from './PhotoButton.tsx'
import { useAuth } from '../auth/context.ts'
import { useCart } from '../cart/context.ts'
import { ChatWidget } from '../chat/ChatWidget.tsx'
import { CompareTray } from './CompareTray.tsx'
import { Bell } from './Bell.tsx'
import { CartDrawer } from './CartDrawer.tsx'

const NAV = [
  { to: '/shop', label: 'Shop all' },
  { to: '/shop/womens', label: "Women's" },
  { to: '/shop/mens', label: "Men's" },
  { to: '/shop/electronics', label: 'Electronics' },
  { to: '/shop/home', label: 'Home' },
]

/** Header search. "Ask AI" mode opens Sylvie's results page instead of the keyword search. */
function SearchBox({ onDone, className = '', id }: { onDone?: () => void; className?: string; id: string }) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [ai, setAi] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  // Photo search: the photo travels to the results page in navigation state, never in the URL.
  const searchPhoto = (photo: string) => {
    setPhotoError(null)
    navigate('/ask', { state: { photo } })
    onDone?.()
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!q.trim()) return
    if (ai) navigate(`/ask?q=${encodeURIComponent(q.trim())}`)
    else navigate(`/shop?q=${encodeURIComponent(q.trim())}`)
    setQ('')
    onDone?.()
  }
  return (
    <form onSubmit={submit} role="search" className={`relative ${className}`}>
      <label htmlFor={id} className="sr-only">
        {ai ? 'Ask Sylvie to find products' : 'Search products'}
      </label>
      {ai ? (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-saffron-dark" aria-hidden>✦</span>
      ) : (
        <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
      )}
      <input
        id={id}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={ai ? 'e.g. running shoes under ₹3,000' : 'Search kurtas, earbuds, books…'}
        className={`w-full rounded-full border bg-mist py-2 pl-9 text-sm ${ai ? 'pr-28' : 'pr-20'} outline-none focus:bg-paper ${ai ? 'border-saffron focus:border-saffron-dark' : 'border-neutral-300 focus:border-ink'}`}
      />
      {ai && <PhotoButton onPhoto={searchPhoto} onError={setPhotoError} className="absolute right-[4.6rem] top-1/2 h-7 w-7 -translate-y-1/2 text-neutral-600 hover:bg-neutral-200" />}
      {photoError && <p role="alert" className="absolute left-3 top-full mt-1 rounded bg-paper px-2 py-1 text-xs text-red-700 shadow">{photoError}</p>}
      <button
        type="button"
        onClick={() => { setAi((v) => !v); setPhotoError(null) }}
        aria-pressed={ai}
        className={`absolute right-1 top-1/2 -translate-y-1/2 rounded-full px-2.5 py-1 text-xs font-medium ${ai ? 'bg-saffron text-ink' : 'text-neutral-600 hover:bg-neutral-200'}`}
        title={ai ? 'Back to keyword search' : 'Describe what you want and Sylvie finds it'}
      >
        ✦ Ask AI
      </button>
    </form>
  )
}

function CartButton() {
  const { lines, setOpen } = useCart()
  const count = lines.reduce((n, l) => n + l.qty, 0)
  return (
    <button onClick={() => setOpen(true)} className="relative rounded-full p-2 hover:bg-mist" aria-label={`Cart, ${count} items`}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
        <path d="M5 8h14l-1.2 11.1a2 2 0 0 1-2 1.9H8.2a2 2 0 0 1-2-1.9L5 8z" />
        <path d="M9 8V6a3 3 0 0 1 6 0v2" />
      </svg>
      {count > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-saffron px-1 text-[11px] font-semibold text-ink">{count}</span>}
    </button>
  )
}

export function Layout() {
  const { user, loading } = useAuth()
  const [open, setOpen] = useState(false)

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-ink focus:px-3 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b print:hidden border-neutral-200 bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="font-display text-2xl tracking-tight">
            ShopEazyyy
          </Link>
          <nav className="hidden items-center gap-6 text-sm lg:flex" aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end className={({ isActive }) => (isActive ? 'font-medium text-ink' : 'text-neutral-600 hover:text-ink')}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <SearchBox id="site-search" className="mx-4 hidden max-w-sm flex-1 md:block" />
          <div className="flex items-center gap-1 text-sm sm:gap-2">
            {user && (
              <Link to="/orders" className="hidden px-2 text-neutral-700 hover:text-ink sm:inline">
                Orders
              </Link>
            )}
            {user && (
              <Link to="/wishlist" className="hidden rounded-full p-2 hover:bg-mist sm:block" aria-label="My wishlist" title="My wishlist">
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
              </Link>
            )}
            {user && <Bell key={user.id} />}
            <CartButton />
            {loading ? (
              <span className="h-9 w-20" aria-hidden />
            ) : user ? (
              <Link to="/account" className="flex items-center gap-2 rounded-full border border-neutral-300 py-1 pl-1 pr-1 hover:border-ink sm:pr-3">
                {user.avatar ? (
                  <img src={sized(user.avatar, 64)} alt="" className="h-7 w-7 rounded-full bg-mist object-cover" />
                ) : (
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-xs font-medium uppercase text-paper">{(user.name ?? user.username).charAt(0)}</span>
                )}
                <span className="hidden max-w-28 truncate sm:inline">{user.name?.split(' ')[0] ?? user.username}</span>
              </Link>
            ) : (
              <>
                <Link to="/signin" className="hidden text-neutral-700 hover:text-ink sm:inline">
                  Sign in
                </Link>
                <Link to="/signup" className="hidden rounded-full bg-ink px-4 py-2 font-medium text-paper hover:bg-charcoal sm:inline-block">
                  Sign up
                </Link>
              </>
            )}
            <button className="p-2 lg:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Menu">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-neutral-200 px-4 py-3 lg:hidden" aria-label="Mobile">
            <SearchBox id="site-search-mobile" onDone={() => setOpen(false)} className="mb-2 md:hidden" />
            {[...NAV, ...(user ? [{ to: '/orders', label: 'My orders' }, { to: '/wishlist', label: 'My wishlist' }, { to: '/tickets', label: 'My tickets' }] : [{ to: '/signin', label: 'Sign in' }, { to: '/signup', label: 'Create account' }]), { to: '/help', label: 'Help Center' }].map((n) => (
              <Link key={n.to} to={n.to} onClick={() => setOpen(false)} className="block py-2 text-neutral-700">
                {n.label}
              </Link>
            ))}
          </nav>
        )}
      </header>

      <main id="main" className="flex-1">
        {/* Most pages load on first visit: a quiet placeholder keeps the footer from jumping up meanwhile. */}
        <Suspense fallback={<div className="min-h-[60vh]" aria-busy="true" />}>
          <Outlet />
        </Suspense>
      </main>
      <div className="print:hidden">
        <CartDrawer />
        <ChatWidget />
        <CompareTray />
      </div>

      <footer className="bg-ink text-neutral-400 print:hidden">
        {/* pb-24 on phones: room for the floating "Ask Sylvie" button, so it doesn't cover the links. */}
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 pt-10 pb-24 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-10">
          <p>
            <span className="font-display text-lg text-paper">ShopEazyyy</span> · A portfolio demo. All products, people and orders are fake.
          </p>
          <nav className="flex flex-wrap gap-x-6 gap-y-1 [&>a]:py-2" aria-label="Footer">
            <Link to="/help" className="hover:text-paper">
              Help Center
            </Link>
            <Link to="/sell" className="hover:text-paper">
              Sell on ShopEazyyy
            </Link>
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
