import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { sized } from '../../../shared/images.ts'
import { COMMISSION, type Earnings, type SellerListing, type SellerOrderLine, type SellerShop } from '../../../shared/market.ts'
import { useAuth } from '../../auth/context.ts'
import { FormError } from '../../components/Field.tsx'
import { api } from '../../lib/api.ts'
import { formatINR } from '../../lib/format.ts'
import { useApi } from '../../lib/useApi.ts'
import { ShopForm } from './ShopForm.tsx'
import { useTitle } from '../../lib/title.ts'

interface Dashboard { shop: SellerShop | null; listings: SellerListing[]; orders: SellerOrderLine[]; earnings: Earnings }

const TABS = [
  { id: 'listings', label: 'Listings' },
  { id: 'orders', label: 'Orders' },
  { id: 'earnings', label: 'Earnings' },
  { id: 'shop', label: 'Shop details' },
] as const
type Tab = (typeof TABS)[number]['id']

const STATUS: Record<string, string> = { placed: 'Placed', shipped: 'Shipped', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' }

export function SellerDashboard() {
  useTitle('Seller dashboard')
  const { user, loading } = useAuth()
  if (loading) return <div className="mx-auto max-w-6xl px-4 py-16 text-neutral-500">Loading…</div>
  if (!user) return <Navigate to="/signin?next=/sell" replace />
  return <DashboardView />
}

function DashboardView() {
  const { data, error, loading, refetch } = useApi<Dashboard>('seller')
  const [params, setParams] = useSearchParams()
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'listings') as Tab

  if (loading && !data) return <div className="mx-auto max-w-6xl px-4 py-16 text-neutral-500">Loading your shop…</div>
  if (error && !data) return <p className="mx-auto max-w-6xl px-4 py-16 text-red-700">{error.message}</p>
  if (!data) return null

  if (!data.shop) {
    return (
      <div className="mx-auto grid max-w-6xl gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-saffron-ink">Sell on ShopEazyyy</p>
          <h1 className="mt-3 font-display text-5xl font-light leading-tight">Open your own shop in a minute.</h1>
          <ul className="mt-8 space-y-4 text-neutral-700">
            <li>
              <strong className="text-ink">Listings go live straight away.</strong> Add photos, prices, sizes and stock.
            </li>
            <li>
              <strong className="text-ink">We handle the rest.</strong> Delivery and returns run automatically in this demo.
            </li>
            <li>
              <strong className="text-ink">See your sales.</strong> Orders and earnings after a {COMMISSION * 100}% commission.
            </li>
          </ul>
          <p className="mt-8 rounded-lg bg-mist p-4 text-sm text-neutral-600">
            This is a demo: no one is really paid, and nothing ships. Please don't list anything you wouldn't want strangers to see, and only use photos you have the right to use.
          </p>
        </div>
        <div className="rounded-2xl border border-neutral-200 p-6 sm:p-8">
          <h2 className="text-lg font-medium">Your shop</h2>
          <div className="mt-5">
            <ShopForm onSaved={refetch} />
          </div>
        </div>
      </div>
    )
  }

  const { shop, listings, orders, earnings } = data
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {shop.logo ? (
            <img src={sized(shop.logo, 160)} alt="" className="h-16 w-16 rounded-full bg-mist object-cover" />
          ) : (
            <span className="grid h-16 w-16 place-items-center rounded-full bg-ink font-display text-2xl text-paper">{shop.name.charAt(0)}</span>
          )}
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-saffron-ink">Seller dashboard</p>
            <h1 className="font-display text-4xl font-light">{shop.name}</h1>
          </div>
        </div>
        <div className="flex gap-3">
          <Link to={`/shops/${shop.slug}`} className="rounded-lg border border-neutral-300 px-4 py-2.5 text-sm font-medium hover:border-ink">
            View shop
          </Link>
          <Link to="/sell/listings/new" className="rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-paper hover:bg-charcoal">
            + Add listing
          </Link>
        </div>
      </div>

      <dl className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Live listings" value={String(listings.filter((l) => !l.paused && !l.hidden).length)} />
        <Stat label="Orders" value={String(earnings.orders)} />
        <Stat label="Units sold" value={String(earnings.units)} />
        <Stat label="Your earnings" value={formatINR(earnings.net)} />
      </dl>

      <div role="tablist" aria-label="Dashboard" className="mt-10 flex gap-6 overflow-x-auto overflow-y-hidden border-b border-neutral-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setParams(t.id === 'listings' ? {} : { tab: t.id }, { replace: true })}
            className={`-mb-px whitespace-nowrap border-b-2 pb-3 text-sm font-medium ${tab === t.id ? 'border-ink' : 'border-transparent text-neutral-500 hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-6">
        {tab === 'listings' && <Listings listings={listings} onChange={refetch} />}
        {tab === 'orders' && <Orders orders={orders} />}
        {tab === 'earnings' && <EarningsView e={earnings} />}
        {tab === 'shop' && (
          <div className="max-w-2xl">
            <ShopForm shop={shop} onSaved={refetch} />
          </div>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-mist p-5">
      <dt className="text-sm text-neutral-500">{label}</dt>
      <dd className="mt-1 font-display text-3xl">{value}</dd>
    </div>
  )
}

function Listings({ listings, onChange }: { listings: SellerListing[]; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string>()

  if (!listings.length) {
    return (
      <div className="rounded-2xl border border-dashed border-neutral-300 p-10 text-center">
        <p className="font-display text-2xl font-light">No listings yet</p>
        <p className="mt-2 text-neutral-600">Add your first product. It goes on sale as soon as you save it.</p>
        <Link to="/sell/listings/new" className="mt-6 inline-block rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-paper">
          + Add listing
        </Link>
      </div>
    )
  }

  const act = async (id: string, run: () => Promise<unknown>) => {
    setBusy(id)
    setError(undefined)
    try {
      await run()
      onChange()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <FormError message={error} />
      <ul className="mt-2 divide-y divide-neutral-200 border-y border-neutral-200">
        {listings.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-4 py-4">
            <img src={sized(l.image, 160)} alt="" className="h-20 w-16 rounded-lg bg-mist object-cover" />
            <div className="min-w-48 flex-1 text-sm">
              <Link to={`/p/${l.slug}`} className="font-medium hover:underline">
                {l.name}
              </Link>
              <p className="text-neutral-500">
                {formatINR(l.price)} · {l.variantCount} variant{l.variantCount === 1 ? '' : 's'} · {l.stock} in stock · {l.sold} sold
              </p>
              <p className="mt-1">
                {l.hidden ? (
                  <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">Taken down by the store</span>
                ) : l.paused ? (
                  <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-600">Paused</span>
                ) : l.stock === 0 ? (
                  <span className="rounded-full bg-saffron/15 px-2 py-0.5 text-xs font-medium">Live, sold out</span>
                ) : (
                  <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">Live</span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-sm">
              <Link to={`/sell/listings/${l.id}`} className="rounded-lg border border-neutral-300 px-3 py-1.5 hover:border-ink">
                Edit
              </Link>
              {!l.hidden && (
                <button
                  disabled={busy === l.id}
                  onClick={() => act(l.id, () => api(`seller/listings/${l.id}/pause`, { body: { paused: !l.paused } }))}
                  className="rounded-lg border border-neutral-300 px-3 py-1.5 hover:border-ink disabled:opacity-50"
                >
                  {l.paused ? 'Put back on sale' : 'Pause'}
                </button>
              )}
              {l.sold === 0 && (
                <DeleteButton name={l.name} disabled={busy === l.id} onConfirm={() => act(l.id, () => api(`seller/listings/${l.id}`, { method: 'DELETE' }))} />
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Two-step delete without a browser confirm() dialog. */
function DeleteButton({ name, disabled, onConfirm }: { name: string; disabled: boolean; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false)
  if (!asking)
    return (
      <button disabled={disabled} onClick={() => setAsking(true)} className="rounded-lg px-3 py-1.5 text-red-700 underline disabled:opacity-50">
        Delete
      </button>
    )
  return (
    <span className="flex items-center gap-2" role="group" aria-label={`Delete ${name}?`}>
      <span className="text-red-700">Delete for good?</span>
      <button onClick={onConfirm} className="rounded-lg bg-red-600 px-3 py-1.5 text-white">
        Yes, delete
      </button>
      <button onClick={() => setAsking(false)} className="px-2 py-1.5 underline">
        Keep
      </button>
    </span>
  )
}

function Orders({ orders }: { orders: SellerOrderLine[] }) {
  if (!orders.length) return <p className="py-10 text-center text-neutral-600">No orders yet. They'll show up here as soon as someone buys from you.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b border-neutral-200 text-neutral-500">
          <tr>
            <th className="py-2 pr-4 font-medium">Order</th>
            <th className="py-2 pr-4 font-medium">Item</th>
            <th className="py-2 pr-4 font-medium">Ship to</th>
            <th className="py-2 pr-4 font-medium">Status</th>
            <th className="py-2 text-right font-medium">You earn</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {orders.map((o, i) => (
            <tr key={`${o.orderId}-${i}`}>
              <td className="py-3 pr-4">
                <span className="font-medium">{o.orderId}</span>
                <span className="block text-xs text-neutral-500">{new Date(o.placedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
              </td>
              <td className="py-3 pr-4">
                {o.name}
                <span className="block text-xs text-neutral-500">
                  {o.variantLabel} · Qty {o.qty}
                </span>
              </td>
              <td className="py-3 pr-4">{o.buyerCity}</td>
              <td className="py-3 pr-4">{o.itemStatus !== 'active' ? o.itemStatus.replace(/_/g, ' ') : STATUS[o.status]}</td>
              <td className="py-3 text-right">
                {o.payout === 'none' ? <span className="text-neutral-400">—</span> : formatINR(Math.round(o.qty * o.unitPrice * (1 - COMMISSION)))}
                <span className="block text-xs text-neutral-500">{o.payout === 'paid' ? 'Paid out' : o.payout === 'pending' ? 'After delivery' : 'No payout'}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function EarningsView({ e }: { e: Earnings }) {
  return (
    <div className="max-w-md">
      <dl className="space-y-3 text-sm">
        <Row label="Sales" value={formatINR(e.gross)} />
        <Row label={`Store commission (${COMMISSION * 100}%)`} value={`−${formatINR(e.commission)}`} />
        <Row label="Your earnings" value={formatINR(e.net)} strong />
        <Row label="Paid out (delivered orders)" value={formatINR(e.paid)} />
        <Row label="Waiting for delivery" value={formatINR(e.pending)} />
      </dl>
      <p className="mt-6 text-xs text-neutral-500">Demo figures only. Cancelled and returned items earn nothing; everything else is paid out once it's delivered.</p>
    </div>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? 'border-t border-neutral-300 pt-3 text-base font-semibold' : ''}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
