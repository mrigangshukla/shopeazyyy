// Pieces shared by the slide-out cart, the cart page and checkout.
import { Link } from 'react-router'
import { sized } from '../../shared/images.ts'
import { MAX_QTY, type CartLine, type cartTotals } from '../../shared/shop.ts'
import { useCart } from '../cart/context.ts'
import { formatINR } from '../lib/format.ts'

/** One product in the cart, with its quantity buttons. `onOpen` runs when the shopper follows a link to it. */
export function CartItem({ line: l, large = false, onOpen }: { line: CartLine; large?: boolean; onOpen?: () => void }) {
  const { setQty, remove } = useCart()
  return (
    <li className={`flex gap-4 ${large ? 'py-5 first:pt-0 last:pb-0' : 'py-4'}`}>
      <Link to={`/p/${l.slug}`} onClick={onOpen} className="shrink-0" tabIndex={-1} aria-hidden>
        <img src={sized(l.image, 240)} alt="" className={`rounded-xl bg-mist object-cover ${large ? 'h-24 w-24 sm:h-32 sm:w-32' : 'h-24 w-24'}`} />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <Link to={`/p/${l.slug}`} onClick={onOpen} className={`line-clamp-2 font-bold hover:underline ${large ? 'sm:text-lg' : 'text-sm'}`}>
            {l.name}
          </Link>
          <button onClick={() => remove(l.variantId).catch(() => {})} className="-mt-1 -mr-1 shrink-0 rounded-full p-1.5 text-red-700 hover:bg-red-50" aria-label={`Remove ${l.name}`} title="Remove">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
            </svg>
          </button>
        </div>
        <p className="mt-0.5 text-xs text-neutral-600">
          {l.variantLabel} · {l.sellerName}
        </p>
        {l.stock === 0 ? (
          <p className="mt-1 text-xs font-medium text-red-700">Sold out. Remove it to check out.</p>
        ) : l.qty > l.stock ? (
          <p className="mt-1 text-xs font-medium text-red-700">Only {l.stock} left. Lower the quantity.</p>
        ) : l.stock <= 3 ? (
          <p className="mt-1 text-xs text-neutral-600">Only {l.stock} left</p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <span className={`font-bold ${large ? 'sm:text-xl' : ''}`}>{formatINR(l.unitPrice * l.qty)}</span>
          <div role="group" aria-label={`Quantity of ${l.name}`} className="flex items-center rounded-full bg-mist px-1">
            <button className="px-3 py-1.5 disabled:opacity-40" onClick={() => setQty(l.variantId, l.qty - 1).catch(() => {})} disabled={l.qty <= 1} aria-label={`One fewer ${l.name}`}>
              −
            </button>
            <span className="w-6 text-center text-sm font-medium" aria-live="polite">
              {l.qty}
            </span>
            <button className="px-3 py-1.5 disabled:opacity-40" onClick={() => setQty(l.variantId, l.qty + 1).catch(() => {})} disabled={l.qty >= Math.min(MAX_QTY, l.stock)} aria-label={`One more ${l.name}`}>
              +
            </button>
          </div>
        </div>
      </div>
    </li>
  )
}

/** Subtotal, savings, delivery and total. */
export function OrderTotals({ totals }: { totals: ReturnType<typeof cartTotals> }) {
  return (
    <dl className="space-y-3">
      <div className="flex justify-between">
        <dt className="text-neutral-600">Items ({totals.items})</dt>
        <dd className="font-bold">{formatINR(totals.subtotal)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-neutral-600">Delivery</dt>
        <dd className="font-bold">{totals.deliveryFee ? formatINR(totals.deliveryFee) : 'Free'}</dd>
      </div>
      <div className="flex justify-between border-t border-neutral-300 pt-3 text-lg">
        <dt>Total</dt>
        <dd className="font-bold">{formatINR(totals.total)}</dd>
      </div>
      {/* already taken off the prices above, so it isn't a line in the sum */}
      {totals.savings > 0 && <div className="text-sm text-green-800"><dt className="inline">You save</dt> <dd className="inline">{formatINR(totals.savings)}</dd></div>}
    </dl>
  )
}
