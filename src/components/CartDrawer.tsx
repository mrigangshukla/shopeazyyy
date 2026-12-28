import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router'
import { FREE_DELIVERY_THRESHOLD } from '../../shared/orders.ts'
import { cartTotals } from '../../shared/shop.ts'
import { useAuth } from '../auth/context.ts'
import { useCart } from '../cart/context.ts'
import { CartItem, OrderTotals } from './CartParts.tsx'
import { formatINR } from '../lib/format.ts'

export function CartDrawer() {
  const { lines, open, setOpen, error } = useCart()
  const { user } = useAuth()
  const navigate = useNavigate()
  const panel = useRef<HTMLDivElement>(null)
  const t = cartTotals(lines)
  const short = lines.some((l) => l.qty > l.stock)
  const toFree = FREE_DELIVERY_THRESHOLD + 1 - t.subtotal

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    panel.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open, setOpen])

  const checkout = () => {
    setOpen(false)
    navigate(user ? '/checkout' : '/signin?next=/checkout')
  }

  return (
    <div className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`} inert={!open}>
      <div className={`absolute inset-0 bg-ink/40 transition-opacity ${open ? 'opacity-100' : 'opacity-0'}`} onClick={() => setOpen(false)} />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Your cart"
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-paper outline-none transition-transform duration-300 ${open ? 'translate-x-0 shadow-2xl' : 'translate-x-full'}`}
      >
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <h2 className="text-2xl font-bold">Your cart</h2>
          <button onClick={() => setOpen(false)} className="rounded-full p-2 hover:bg-mist" aria-label="Close cart">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {lines.length > 0 && (
          <div className="border-b border-neutral-200 px-5 py-3 text-sm">
            {toFree > 0 ? (
              <>
                Add <strong>{formatINR(toFree)}</strong> more for free delivery.
              </>
            ) : (
              <span className="text-green-700">You've unlocked free delivery.</span>
            )}
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-mist">
              <div className="h-full rounded-full bg-ink transition-all" style={{ width: `${Math.min(100, (t.subtotal / (FREE_DELIVERY_THRESHOLD + 1)) * 100)}%` }} />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5">
          {error && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {lines.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-xl font-bold">Your cart is empty</p>
              <p className="mt-2 text-sm text-neutral-500">Find something you like, or ask Sylvie for ideas.</p>
              <Link to="/shop" onClick={() => setOpen(false)} className="mt-6 inline-block rounded-full bg-ink px-6 py-2.5 text-sm font-medium text-paper">
                Start shopping
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-neutral-200">
              {lines.map((l) => (
                <CartItem key={l.variantId} line={l} onOpen={() => setOpen(false)} />
              ))}
            </ul>
          )}
        </div>

        {lines.length > 0 && (
          <div className="border-t border-neutral-200 px-5 py-4">
            <OrderTotals totals={t} />
            <button onClick={checkout} disabled={short} className="mt-4 w-full rounded-full bg-ink py-3.5 font-medium text-paper hover:bg-charcoal disabled:cursor-not-allowed disabled:opacity-50">
              {user ? 'Checkout' : 'Sign in to check out'}
            </button>
            <Link to="/cart" onClick={() => setOpen(false)} className="mt-3 block text-center text-sm underline underline-offset-4">
              View full cart
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
