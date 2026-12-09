import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router'
import { sized } from '../../shared/images.ts'
import { FREE_DELIVERY_THRESHOLD } from '../../shared/orders.ts'
import { cartTotals, MAX_QTY } from '../../shared/shop.ts'
import { useAuth } from '../auth/context.ts'
import { useCart } from '../cart/context.ts'
import { formatINR } from '../lib/format.ts'

export function CartDrawer() {
  const { lines, open, setOpen, setQty, remove, error } = useCart()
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
    <div className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
      <div className={`absolute inset-0 bg-ink/40 transition-opacity ${open ? 'opacity-100' : 'opacity-0'}`} onClick={() => setOpen(false)} />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Your cart"
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-paper shadow-2xl outline-none transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <h2 className="font-display text-2xl">Your cart</h2>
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
              <div className="h-full rounded-full bg-saffron transition-all" style={{ width: `${Math.min(100, (t.subtotal / (FREE_DELIVERY_THRESHOLD + 1)) * 100)}%` }} />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5">
          {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {lines.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-display text-xl">Your cart is empty</p>
              <p className="mt-2 text-sm text-neutral-500">Find something you like, or ask Sylvie for ideas.</p>
              <Link to="/shop" onClick={() => setOpen(false)} className="mt-6 inline-block rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-paper">
                Start shopping
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-neutral-200">
              {lines.map((l) => (
                <li key={l.variantId} className="flex gap-4 py-4">
                  <Link to={`/p/${l.slug}`} onClick={() => setOpen(false)} className="shrink-0">
                    <img src={sized(l.image, 160)} alt="" className="h-24 w-20 rounded-lg bg-mist object-cover" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link to={`/p/${l.slug}`} onClick={() => setOpen(false)} className="line-clamp-2 text-sm font-medium hover:underline">
                      {l.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-neutral-500">
                      {l.variantLabel} · {l.sellerName}
                    </p>
                    {l.stock === 0 ? (
                      <p className="mt-1 text-xs font-medium text-red-600">Sold out. Remove it to check out.</p>
                    ) : l.qty > l.stock ? (
                      <p className="mt-1 text-xs font-medium text-red-600">Only {l.stock} left. Lower the quantity.</p>
                    ) : l.stock <= 3 ? (
                      <p className="mt-1 text-xs text-saffron-dark">Only {l.stock} left</p>
                    ) : null}
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex items-center rounded-lg border border-neutral-300">
                        <button className="px-2.5 py-1 disabled:opacity-40" onClick={() => setQty(l.variantId, l.qty - 1).catch(() => {})} disabled={l.qty <= 1} aria-label={`One fewer ${l.name}`}>
                          −
                        </button>
                        <span className="w-6 text-center text-sm" aria-live="polite">
                          {l.qty}
                        </span>
                        <button className="px-2.5 py-1 disabled:opacity-40" onClick={() => setQty(l.variantId, l.qty + 1).catch(() => {})} disabled={l.qty >= Math.min(MAX_QTY, l.stock)} aria-label={`One more ${l.name}`}>
                          +
                        </button>
                      </div>
                      <span className="text-sm font-medium">{formatINR(l.unitPrice * l.qty)}</span>
                    </div>
                    <button onClick={() => remove(l.variantId).catch(() => {})} className="mt-1 text-xs text-neutral-500 underline underline-offset-2 hover:text-ink">
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {lines.length > 0 && (
          <div className="border-t border-neutral-200 px-5 py-4">
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between">
                <dt>Subtotal ({t.items} items)</dt>
                <dd>{formatINR(t.subtotal)}</dd>
              </div>
              {t.savings > 0 && (
                <div className="flex justify-between text-green-700">
                  <dt>You save</dt>
                  <dd>{formatINR(t.savings)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt>Delivery</dt>
                <dd>{t.deliveryFee ? formatINR(t.deliveryFee) : 'Free'}</dd>
              </div>
              <div className="flex justify-between pt-1 text-base font-semibold">
                <dt>Total</dt>
                <dd>{formatINR(t.total)}</dd>
              </div>
            </dl>
            <button onClick={checkout} disabled={short} className="mt-4 w-full rounded-lg bg-ink py-3 font-medium text-paper hover:bg-charcoal disabled:cursor-not-allowed disabled:opacity-50">
              {user ? 'Checkout' : 'Sign in to check out'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
