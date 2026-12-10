// A printable invoice for an order. "Download PDF" opens the browser's print dialog, where
// "Save as PDF" makes the file; the site's header, footer and chat are hidden when printing.
import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { PAYMENT_METHODS } from '../../shared/shop.ts'
import { useAuth } from '../auth/context.ts'
import { formatINR } from '../lib/format.ts'
import { date, ITEM_STATUS_TEXT, type OrderData } from '../lib/orders.ts'
import { useApi } from '../lib/useApi.ts'
import { NotFound } from './NotFound.tsx'

export function Invoice() {
  const { user, loading: authLoading } = useAuth()
  const { id } = useParams()
  const { data, error } = useApi<{ order: OrderData }>(user ? `orders/${id}` : null)
  const o = data?.order

  // The saved PDF is named after the page title.
  useEffect(() => {
    if (!o) return
    const before = document.title
    document.title = `ShopEazyyy invoice ${o.id}`
    return () => { document.title = before }
  }, [o])

  if (authLoading) return null
  if (!user) return <Navigate to={`/signin?next=/orders/${id}/invoice`} replace />
  if (error?.status === 404) return <NotFound />
  if (!o) return <p className="mx-auto max-w-3xl px-4 py-16 text-neutral-500">{error?.message ?? 'Loading…'}</p>

  const a = o.address
  const sellers = [...new Set(o.items.map((i) => i.sellerName))]
  const refunded = o.refunds.reduce((n, r) => n + r.amount, 0)
  const paid = o.paymentStatus === 'paid'
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={`/orders/${o.id}`} className="text-sm text-neutral-600 hover:underline">← Back to order</Link>
        <button onClick={() => window.print()} className="rounded-full bg-ink px-5 py-2 text-sm font-medium text-paper hover:bg-charcoal">Download PDF</button>
      </div>

      <article className="rounded-2xl border border-neutral-200 p-8 text-sm print:rounded-none print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-neutral-200 pb-6">
          <div>
            <p className="font-display text-3xl">ShopEazyyy</p>
            <p className="mt-1 text-neutral-500">Marketplace of independent Indian shops</p>
          </div>
          <div className="text-right">
            <h1 className="text-lg font-semibold uppercase tracking-wider">Invoice</h1>
            <p>No. INV-{o.id}</p>
            <p className="text-neutral-500">Date {date(o.placedAt)}</p>
            <p className="text-neutral-500">Order {o.id}</p>
          </div>
        </header>

        <div className="grid gap-6 border-b border-neutral-200 py-6 sm:grid-cols-3 print:grid-cols-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-neutral-500">Deliver to</p>
            <p className="mt-1 font-medium">{a.full_name}</p>
            <p>{a.line1}{a.line2 ? `, ${a.line2}` : ''}</p>
            <p>{a.city}, {a.state} {a.pincode}</p>
            {a.phone && <p>{a.phone}</p>}
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-neutral-500">Sold by</p>
            {sellers.map((s) => <p key={s} className="mt-1">{s}</p>)}
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-neutral-500">Payment</p>
            <p className="mt-1">{PAYMENT_METHODS[o.paymentMethod]}</p>
            <p className="text-neutral-500">{paid ? 'Paid' : o.paymentStatus === 'cod_pending' ? 'To pay on delivery' : o.paymentStatus}</p>
          </div>
        </div>

        <table className="mt-6 w-full text-left">
          <thead className="border-b border-neutral-300 text-xs uppercase tracking-wider text-neutral-500">
            <tr><th className="py-2 font-medium">Item</th><th className="py-2 text-right font-medium">Qty</th><th className="py-2 text-right font-medium">Price</th><th className="py-2 text-right font-medium">Amount</th></tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {o.items.map((i) => (
              <tr key={i.id} className="align-top">
                <td className="py-3 pr-4">
                  <p className={i.status === 'cancelled' ? 'text-neutral-500 line-through' : ''}>{i.name}</p>
                  <p className="text-xs text-neutral-500">{i.variantLabel} · {i.sellerName}{ITEM_STATUS_TEXT[i.status] ? ` · ${ITEM_STATUS_TEXT[i.status]}` : ''}</p>
                </td>
                <td className="py-3 text-right">{i.qty}</td>
                <td className="py-3 text-right">{formatINR(i.unitPrice)}</td>
                <td className="py-3 text-right">{formatINR(i.unitPrice * i.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto mt-6 max-w-xs space-y-1">
          <div className="flex justify-between"><dt>Items</dt><dd>{formatINR(o.subtotal)}</dd></div>
          <div className="flex justify-between"><dt>Delivery</dt><dd>{o.deliveryFee ? formatINR(o.deliveryFee) : 'Free'}</dd></div>
          <div className="flex justify-between border-t border-neutral-300 pt-1 text-base font-semibold"><dt>Total</dt><dd>{formatINR(o.total)}</dd></div>
          {refunded > 0 && (
            <>
              {o.refunds.map((r) => (
                <div key={r.id} className="flex justify-between text-neutral-600">
                  <dt>Refund {r.id}{r.status === 'pending' ? ' (pending)' : ''}{r.method === 'wallet' ? ', to wallet' : ''}</dt>
                  <dd>−{formatINR(r.amount)}</dd>
                </div>
              ))}
              <div className="flex justify-between border-t border-neutral-300 pt-1 font-semibold"><dt>Net</dt><dd>{formatINR(o.total - refunded)}</dd></div>
            </>
          )}
        </dl>

        <footer className="mt-10 border-t border-neutral-200 pt-4 text-xs text-neutral-500">
          Prices include GST. This invoice is from a portfolio demo: the store, sellers, people and orders are fake, and it isn't a tax document.
        </footer>
      </article>
    </div>
  )
}
