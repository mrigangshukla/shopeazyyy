import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { sized } from '../../../shared/images.ts'
import { cartTotals, PAYMENT_METHODS, SIMULATIONS, type Address, type CartLine, type PaymentMethod, type Simulation } from '../../../shared/shop.ts'
import { useAuth } from '../../auth/context.ts'
import { useCart } from '../../cart/context.ts'
import { Button, FormError } from '../../components/Field.tsx'
import { pad, useCountdown } from '../../lib/countdown.ts'
import { api, ApiError } from '../../lib/api.ts'
import { formatINR } from '../../lib/format.ts'
import { useApi } from '../../lib/useApi.ts'
import { AddressForm } from './AddressForm.tsx'
import { useTitle } from '../../lib/title.ts'

interface Hold { holdId: string; expiresAt: string; lines: CartLine[]; totals: ReturnType<typeof cartTotals>; address: Record<string, string> }

export function Checkout() {
  useTitle('Checkout')
  const { user, loading } = useAuth()
  if (loading) return <div className="mx-auto max-w-5xl px-4 py-16 text-neutral-500">Loading…</div>
  if (!user) return <Navigate to="/signin?next=/checkout" replace />
  return <CheckoutFlow />
}

function CheckoutFlow() {
  const { user } = useAuth()
  const { lines, loading: cartLoading, refresh } = useCart()
  const navigate = useNavigate()
  const addresses = useApi<{ addresses: Address[] }>('addresses')
  const [list, setList] = useState<Address[] | null>(null)
  const [addressId, setAddressId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [hold, setHold] = useState<Hold | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const holdRef = useRef<string | null>(null)

  const all = list ?? addresses.data?.addresses ?? []
  const chosen = addressId ?? all.find((a) => a.isDefault)?.id ?? all[0]?.id ?? null
  const totals = cartTotals(lines)
  const short = lines.filter((l) => l.qty > l.stock)

  // If the shopper leaves the payment step, give the stock back straight away instead of after 10 minutes.
  useEffect(() => {
    holdRef.current = hold?.holdId ?? null
  }, [hold])
  useEffect(() => {
    const release = () => {
      const id = holdRef.current
      if (id) navigator.sendBeacon('/api/checkout/cancel', new Blob([JSON.stringify({ holdId: id })], { type: 'application/json' }))
    }
    window.addEventListener('pagehide', release)
    return () => {
      window.removeEventListener('pagehide', release)
      release()
    }
  }, [])

  const proceed = async () => {
    if (!chosen) return setError('Add a delivery address first.')
    setBusy(true)
    setError(null)
    try {
      setHold(await api<Hold>('checkout/hold', { body: { addressId: chosen } }))
      window.scrollTo({ top: 0 })
    } catch (err) {
      setError((err as Error).message)
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const back = async () => {
    const id = hold?.holdId
    setHold(null)
    holdRef.current = null
    if (id) await api('checkout/cancel', { body: { holdId: id } }).catch(() => {})
    await refresh()
  }

  if (hold) {
    return (
      <Payment
        hold={hold}
        onBack={back}
        onFailed={async (message) => {
          holdRef.current = null
          setHold(null)
          setError(message)
          await refresh()
        }}
        onPaid={(orderId) => {
          holdRef.current = null
          refresh()
          navigate(`/orders/${orderId}?placed=1`, { replace: true })
        }}
      />
    )
  }

  if (!cartLoading && lines.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="font-display text-4xl font-light">Your cart is empty</h1>
        {error && <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        <Link to="/shop" className="mt-8 inline-block rounded-lg bg-ink px-6 py-3 font-medium text-paper">
          Continue shopping
        </Link>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-5xl font-light">Checkout</h1>
      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_380px]">
        <div className="space-y-8">
          <section className="rounded-2xl border border-neutral-200 p-6" aria-labelledby="addr-h">
            <h2 id="addr-h" className="text-lg font-medium">
              1. Delivery address
            </h2>
            {addresses.loading && !all.length ? (
              <p className="mt-4 text-neutral-500">Loading addresses…</p>
            ) : all.length === 0 || adding ? (
              <div className="mt-4">
                <AddressForm
                  defaultName={user?.name ?? ''}
                  onCancel={all.length ? () => setAdding(false) : undefined}
                  onSaved={(l) => {
                    setList(l)
                    setAddressId(l.find((a) => a.isDefault)?.id ?? l[0].id)
                    setAdding(false)
                  }}
                />
              </div>
            ) : (
              <>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Delivery address">
                  {all.map((a) => (
                    <label key={a.id} className={`cursor-pointer rounded-xl border p-4 text-sm transition ${chosen === a.id ? 'border-ink ring-1 ring-ink' : 'border-neutral-300 hover:border-neutral-500'}`}>
                      <input type="radio" name="address" className="sr-only" checked={chosen === a.id} onChange={() => setAddressId(a.id)} />
                      <span className="block font-medium">{a.fullName}</span>
                      <span className="mt-1 block text-neutral-600">
                        {a.line1}
                        {a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.state} {a.pincode}
                      </span>
                      <span className="mt-1 block text-neutral-500">+91 {a.phone.replace(/^\+91\s?/, '')}</span>
                    </label>
                  ))}
                </div>
                <button onClick={() => setAdding(true)} className="mt-4 text-sm underline underline-offset-4">
                  + Add a new address
                </button>
              </>
            )}
          </section>

          <section className="rounded-2xl border border-neutral-200 p-6" aria-labelledby="items-h">
            <h2 id="items-h" className="text-lg font-medium">
              2. Review items
            </h2>
            <ul className="mt-4 divide-y divide-neutral-200">
              {lines.map((l) => (
                <li key={l.variantId} className="flex gap-4 py-4">
                  <img src={sized(l.image, 160)} alt="" className="h-24 w-20 rounded-lg bg-mist object-cover" />
                  <div className="flex-1 text-sm">
                    <Link to={`/p/${l.slug}`} className="font-medium hover:underline">
                      {l.name}
                    </Link>
                    <p className="text-neutral-500">
                      {l.variantLabel} · Qty {l.qty} · {l.sellerName}
                    </p>
                    {l.stock === 0 ? (
                      <p className="mt-1 font-medium text-red-600">Sold out. Remove it from your cart to continue.</p>
                    ) : l.qty > l.stock ? (
                      <p className="mt-1 font-medium text-red-600">Only {l.stock} left. Lower the quantity in your cart.</p>
                    ) : null}
                  </div>
                  <p className="text-sm font-medium">{formatINR(l.unitPrice * l.qty)}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="h-fit rounded-2xl bg-mist p-6 lg:sticky lg:top-24">
          <h2 className="text-lg font-medium">Order summary</h2>
          <Summary totals={totals} />
          {error && <FormError message={error} />}
          <Button onClick={proceed} loading={busy} disabled={!chosen || short.length > 0 || lines.length === 0} className="mt-4 w-full py-3">
            Proceed to pay {formatINR(totals.total)}
          </Button>
          <p className="mt-3 text-xs text-neutral-500">We'll hold your items for 10 minutes while you pay.</p>
        </aside>
      </div>
    </div>
  )
}

function Summary({ totals }: { totals: ReturnType<typeof cartTotals> }) {
  return (
    <dl className="mt-4 space-y-2 text-sm">
      <div className="flex justify-between">
        <dt>Items ({totals.items})</dt>
        <dd>{formatINR(totals.subtotal)}</dd>
      </div>
      {totals.savings > 0 && (
        <div className="flex justify-between text-green-700">
          <dt>Savings</dt>
          <dd>−{formatINR(totals.savings)}</dd>
        </div>
      )}
      <div className="flex justify-between">
        <dt>Delivery</dt>
        <dd>{totals.deliveryFee ? formatINR(totals.deliveryFee) : 'Free'}</dd>
      </div>
      <div className="flex justify-between border-t border-neutral-300 pt-3 text-base font-semibold">
        <dt>Total</dt>
        <dd>{formatINR(totals.total)}</dd>
      </div>
    </dl>
  )
}

function Payment({ hold, onBack, onFailed, onPaid }: { hold: Hold; onBack: () => void; onFailed: (message: string) => void; onPaid: (orderId: string) => void }) {
  const [method, setMethod] = useState<PaymentMethod>('upi')
  const [simulate, setSimulate] = useState<Simulation>('none')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const c = useCountdown(hold.expiresAt)
  const expired = c.ms === 0

  const pay = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await api<{ orderId: string }>('checkout/pay', { body: { holdId: hold.holdId, method, simulate: method === 'cod' ? 'none' : simulate } })
      onPaid(r.orderId)
    } catch (err) {
      const e = err as ApiError
      if (e.status === 402 || e.status === 410) onFailed(e.message)
      else setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <button onClick={onBack} className="text-sm text-neutral-600 underline underline-offset-4 hover:text-ink">
        ← Back to checkout
      </button>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-5xl font-light">Payment</h1>
        <p className={`rounded-full px-4 py-2 text-sm tabular-nums ${c.ms < 120_000 ? 'bg-red-50 text-red-700' : 'bg-mist'}`} aria-live="polite">
          {expired ? 'Hold expired' : `Items held for ${pad(c.minutes)}:${pad(c.seconds)}`}
        </p>
      </div>

      <div role="note" className="mt-6 rounded-xl border-2 border-dashed border-saffron bg-saffron/10 p-4 text-sm">
        <p className="font-medium">This is a demo store: no real payment is taken.</p>
        <p className="mt-1 text-neutral-700">There are no card or UPI fields on purpose. Never enter real payment details on a demo site.</p>
      </div>

      <section className="mt-8" aria-labelledby="pm-h">
        <h2 id="pm-h" className="text-lg font-medium">
          How would you like to pay?
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Payment method">
          {(Object.keys(PAYMENT_METHODS) as PaymentMethod[]).map((m) => (
            <label key={m} className={`cursor-pointer rounded-xl border p-4 transition ${method === m ? 'border-ink ring-1 ring-ink' : 'border-neutral-300 hover:border-neutral-500'}`}>
              <input type="radio" name="method" className="sr-only" checked={method === m} onChange={() => setMethod(m)} />
              <span className="block font-medium">{PAYMENT_METHODS[m]}</span>
              <span className="mt-1 block text-xs text-neutral-500">{m === 'upi' ? 'Pay with any UPI app' : m === 'card' ? 'Credit or debit card' : 'Pay when it arrives'}</span>
            </label>
          ))}
        </div>

        {method !== 'cod' && (
          <fieldset className="min-w-0 mt-6 rounded-xl bg-mist p-4">
            <legend className="sr-only">Simulate a payment outcome</legend>
            <p className="text-sm font-medium">Simulate the bank's answer</p>
            <p className="text-xs text-neutral-500">Try a failure to see how the store (and later Sylvie) handles it.</p>
            <div className="mt-3 space-y-2 text-sm">
              {(Object.keys(SIMULATIONS) as Simulation[]).map((s) => (
                <label key={s} className="flex cursor-pointer items-center gap-2">
                  <input type="radio" name="simulate" checked={simulate === s} onChange={() => setSimulate(s)} className="accent-ink" />
                  {SIMULATIONS[s]}
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </section>

      <section className="mt-8 rounded-2xl border border-neutral-200 p-6">
        <p className="text-sm text-neutral-500">Delivering to</p>
        <p className="mt-1 text-sm">
          <strong>{hold.address.full_name}</strong>, {hold.address.line1}
          {hold.address.line2 ? `, ${hold.address.line2}` : ''}, {hold.address.city}, {hold.address.state} {hold.address.pincode}
        </p>
        <Summary totals={hold.totals} />
      </section>

      {error && (
        <div className="mt-4">
          <FormError message={error} />
        </div>
      )}
      <Button onClick={pay} loading={busy} disabled={expired} className="mt-6 w-full py-3.5 text-base">
        {method === 'cod' ? `Place order · ${formatINR(hold.totals.total)}` : `Pay ${formatINR(hold.totals.total)}`}
      </Button>
      {expired && (
        <p className="mt-3 text-center text-sm text-red-700">
          Your 10-minute hold ran out.{' '}
          <button onClick={onBack} className="underline">
            Go back
          </button>{' '}
          to try again.
        </p>
      )}
    </div>
  )
}
