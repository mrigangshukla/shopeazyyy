import { Link } from 'react-router'
import { FREE_DELIVERY_THRESHOLD } from '../../shared/orders.ts'
import { cartTotals } from '../../shared/shop.ts'
import { useAuth } from '../auth/context.ts'
import { useCart } from '../cart/context.ts'
import { CartItem, OrderTotals } from '../components/CartParts.tsx'
import { FormError } from '../components/Field.tsx'
import { formatINR } from '../lib/format.ts'
import { useTitle } from '../lib/title.ts'

const CHECKOUT = 'mt-6 flex w-full items-center justify-center gap-3 rounded-full bg-ink py-4 font-medium text-paper'

export function Cart() {
  useTitle('Your cart')
  const { user } = useAuth()
  const { lines, loading, error } = useCart()
  const totals = cartTotals(lines)
  const short = lines.some((l) => l.qty > l.stock)
  const toFree = FREE_DELIVERY_THRESHOLD + 1 - totals.subtotal

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <nav className="text-sm text-neutral-500" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-ink">
          Home
        </Link>{' '}
        / <span className="text-ink">Cart</span>
      </nav>
      <h1 className="page-title mt-4">Your cart</h1>
      {error && <div className="mt-6"><FormError message={error} /></div>}

      {loading && !lines.length ? (
        <div className="mt-6 h-64 animate-pulse rounded-[20px] bg-mist" aria-busy="true" />
      ) : !lines.length ? (
        <div className="mt-6 rounded-[20px] bg-mist px-6 py-16 text-center">
          <p className="text-2xl font-bold">Your cart is empty</p>
          <p className="mt-2 text-neutral-600">Find something you like, or ask Sylvie for ideas.</p>
          <Link to="/shop" className="mt-6 inline-block rounded-full bg-ink px-8 py-3.5 font-medium text-paper hover:bg-charcoal">
            Start shopping
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 items-start gap-5 lg:grid-cols-[1fr_400px]">
          <section aria-label="Items" className="min-w-0 rounded-[20px] border border-neutral-200 p-4 sm:p-6">
            <ul className="divide-y divide-neutral-200">
              {lines.map((l) => (
                <CartItem key={l.variantId} line={l} large />
              ))}
            </ul>
          </section>
          <aside className="rounded-[20px] border border-neutral-200 p-5 sm:p-6 lg:sticky lg:top-24" aria-labelledby="sum-h">
            <h2 id="sum-h" className="mb-5 text-2xl font-bold">
              Order summary
            </h2>
            <OrderTotals totals={totals} />
            {toFree > 0 && (
              <p className="mt-4 text-sm text-neutral-600">
                Add <strong className="text-ink">{formatINR(toFree)}</strong> more for free delivery.
              </p>
            )}
            {short ? (
              <>
                <button disabled className={`${CHECKOUT} cursor-not-allowed opacity-50`}>
                  Go to checkout
                </button>
                <p className="mt-3 text-sm text-red-700">Some items don't have enough stock. Lower the quantity or remove them first.</p>
              </>
            ) : (
              <Link to={user ? '/checkout' : '/signin?next=/checkout'} className={`${CHECKOUT} hover:bg-charcoal`}>
                {user ? 'Go to checkout' : 'Sign in to check out'} <span aria-hidden>→</span>
              </Link>
            )}
            <Link to="/shop" className="mt-4 block text-center text-sm underline underline-offset-4">
              Continue shopping
            </Link>
          </aside>
        </div>
      )}
    </div>
  )
}
