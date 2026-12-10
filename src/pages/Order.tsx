import { useEffect } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { sized } from '../../shared/images.ts'
import { PAYMENT_METHODS } from '../../shared/shop.ts'
import { useAuth } from '../auth/context.ts'
import { formatINR } from '../lib/format.ts'
import { ITEM_STATUS_TEXT, STATUS_TEXT, time, type OrderData } from '../lib/orders.ts'
import { useApi } from '../lib/useApi.ts'
import { NotFound } from './NotFound.tsx'
import { AskSylvie } from '../chat/AskSylvie.tsx'
import { ExchangeForm } from '../components/ExchangeForm.tsx'
import { useTitle } from '../lib/title.ts'

export function Order() {
  const { user, loading: authLoading } = useAuth()
  const { id } = useParams()
  useTitle(id ? `Order ${id}` : 'Order')
  const [params] = useSearchParams()
  const { data, error, loading, refetch } = useApi<{ order: OrderData }>(user ? `orders/${id}` : null)
  const o = data?.order

  // Demo orders move fast (shipped in 2 minutes, delivered in 10), so keep the timeline fresh.
  useEffect(() => {
    // Also while a return or exchange is on its way (it completes a few minutes later).
    const moving = o?.items.some((i) => i.status.endsWith('_requested'))
    if (!o || ((o.status === 'delivered' || o.status === 'cancelled') && !moving)) return
    const t = setInterval(refetch, 20_000)
    return () => clearInterval(t)
  }, [o, refetch])

  if (authLoading) return null
  if (!user) return <Navigate to={`/signin?next=/orders/${id}`} replace />
  if (error?.status === 404) return <NotFound />
  if (loading && !o) return <div className="mx-auto max-w-4xl px-4 py-16 text-neutral-500">Loading your order…</div>
  if (!o) return <p className="mx-auto max-w-4xl px-4 py-16 text-red-700">{error?.message}</p>

  const placed = params.get('placed') === '1'
  const a = o.address
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      {placed && (
        <div className="mb-10 rounded-2xl bg-ink p-8 text-paper">
          <p className="text-xs uppercase tracking-[0.3em] text-saffron">Thank you</p>
          <h1 className="mt-3 font-display text-4xl font-light">Your order is confirmed.</h1>
          <p className="mt-3 text-neutral-400">
            Order <strong className="text-paper">{o.id}</strong>. In this demo it ships in about 2 minutes and arrives in about 10. Keep this page open to watch it move.
          </p>
        </div>
      )}

      <Link to="/orders" className="text-sm text-neutral-600 hover:underline">← My orders</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-neutral-500">Order {o.id}</p>
          {/* The page's main heading, unless the "order confirmed" banner above already is. */}
          {placed
            ? <h2 className="font-display text-4xl font-light">{STATUS_TEXT[o.status]}</h2>
            : <h1 className="font-display text-4xl font-light">{STATUS_TEXT[o.status]}</h1>}
        </div>
        <div className="sm:text-right">
          <p className="text-sm text-neutral-500">Placed {time(o.placedAt)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 sm:mt-1 sm:justify-end">
            <Link to={`/orders/${o.id}/invoice`} className="text-sm underline underline-offset-4">Invoice</Link>
            <AskSylvie text={`I need help with order ${o.id}: `} label="Help with this order" />
          </div>
        </div>
      </div>

      {o.status === 'cancelled' ? (
        <p className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">This order was cancelled on {time(o.cancelledAt!)}.</p>
      ) : (
        <ol className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-4 sm:gap-6" aria-label="Delivery progress">
          {o.timeline.map((t, i) => (
            <li key={t.step} className="relative flex items-center gap-3 sm:block">
              <div className="flex items-center">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm ${t.done ? 'bg-saffron text-ink' : 'border-2 border-neutral-300 text-neutral-400'}`} aria-hidden>
                  {t.done ? '✓' : i + 1}
                </span>
                {i < o.timeline.length - 1 && <span className={`ml-2 hidden h-0.5 flex-1 sm:block ${o.timeline[i + 1].done ? 'bg-saffron' : 'bg-neutral-200'}`} aria-hidden />}
              </div>
              <div>
                <p className={`text-sm font-medium sm:mt-3 ${t.done ? '' : 'text-neutral-500'}`}>{t.label}</p>
                <p className="text-xs text-neutral-500">
                  {t.done ? time(t.at) : `Expected ${time(t.at)}`}
                  <span className="sr-only">{t.done ? ' (done)' : ' (not yet)'}</span>
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-3">
        <div className="rounded-2xl border border-neutral-200 p-5 text-sm">
          <p className="text-neutral-500">Delivering to</p>
          <p className="mt-1 font-medium">{a.full_name}</p>
          <p className="text-neutral-600">
            {a.line1}
            {a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.state} {a.pincode}
          </p>
        </div>
        <div className="rounded-2xl border border-neutral-200 p-5 text-sm">
          <p className="text-neutral-500">Courier</p>
          <p className="mt-1 font-medium">{o.courier}</p>
          <p className="text-neutral-600">Tracking {o.trackingNumber}</p>
        </div>
        <div className="rounded-2xl border border-neutral-200 p-5 text-sm">
          <p className="text-neutral-500">Payment</p>
          <p className="mt-1 font-medium">{PAYMENT_METHODS[o.paymentMethod]}</p>
          <p className="text-neutral-600">{o.paymentStatus === 'cod_pending' ? `Pay ${formatINR(o.total)} on delivery` : o.paymentStatus === 'paid' ? 'Paid' : o.paymentStatus}</p>
        </div>
      </div>

      <section className="mt-10" aria-labelledby="oi-h">
        <h3 id="oi-h" className="text-lg font-medium">
          Items
        </h3>
        <ul className="mt-4 divide-y divide-neutral-200 border-y border-neutral-200">
          {o.items.map((i) => (
            <li key={i.id} className="flex gap-4 py-4">
              <img src={sized(i.image, 160)} alt="" className="h-24 w-20 rounded-lg bg-mist object-cover" />
              <div className="flex-1 text-sm">
                <Link to={`/p/${i.slug}`} className="font-medium hover:underline">
                  {i.name}
                </Link>
                <p className="text-neutral-500">
                  {i.variantLabel} · Qty {i.qty} · Sold by {i.sellerName}
                </p>
                {ITEM_STATUS_TEXT[i.status] && (
                  <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${i.status === 'cancelled' ? 'bg-red-50 text-red-800' : 'bg-mist text-ink'}`}>
                    {ITEM_STATUS_TEXT[i.status]}{i.exchangeLabel ? `: for ${i.exchangeLabel}` : ''}
                  </span>
                )}
                {i.exchangeOptions && <ExchangeForm orderId={o.id} item={i} onDone={refetch} />}
              </div>
              <p className="text-sm font-medium">{formatINR(i.unitPrice * i.qty)}</p>
            </li>
          ))}
        </ul>
        <dl className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
          <div className="flex justify-between">
            <dt>Items</dt>
            <dd>{formatINR(o.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Delivery</dt>
            <dd>{o.deliveryFee ? formatINR(o.deliveryFee) : 'Free'}</dd>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <dt>Total</dt>
            <dd>{formatINR(o.total)}</dd>
          </div>
        </dl>
      </section>

      {o.refunds.length > 0 && (
        <section className="mt-10" aria-labelledby="rf-h">
          <h3 id="rf-h" className="text-lg font-medium">Refunds</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {o.refunds.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-mist px-4 py-3">
                <span>
                  {formatINR(r.amount)} {r.method === 'wallet' ? 'to your ShopEazyyy wallet' : `to your ${PAYMENT_METHODS[o.paymentMethod]}`}
                  <span className="text-neutral-500"> · {r.reason}</span>
                </span>
                <span className={r.status === 'processed' ? 'font-medium text-green-800' : 'text-neutral-600'}>{r.status === 'processed' ? 'Refunded' : 'On its way'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="mt-10 text-sm text-neutral-500">Need to cancel, return or ask about this order? Sylvie can do it for you: tap "Help with this order".</p>
    </div>
  )
}
