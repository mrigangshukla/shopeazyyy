// "Exchange" on the order page: pick another size or colour of the same product (same price).
import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../lib/api.ts'
import type { OrderItem } from '../lib/orders.ts'

export function ExchangeForm({ orderId, item, onDone }: { orderId: string; item: OrderItem; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [variantId, setVariantId] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const options = item.exchangeOptions ?? []

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 text-sm font-medium underline underline-offset-2 hover:text-saffron-dark">
        Exchange size or colour
      </button>
    )
  }
  if (!options.length) {
    return <p className="mt-2 text-sm text-neutral-600">No other size or colour of this item is in stock at the same price right now. You can return it instead (ask Sylvie).</p>
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api(`orders/${orderId}/exchange`, { method: 'POST', body: { itemId: item.id, variantId, reason } })
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
      setBusy(false)
    }
  }

  const field = `exchange-${item.id}`
  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-xl border border-neutral-200 p-3">
      <div>
        <label htmlFor={`${field}-v`} className="block text-xs font-medium text-neutral-600">Exchange for</label>
        <select id={`${field}-v`} required value={variantId} onChange={(e) => setVariantId(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2">
          <option value="">Choose…</option>
          {options.map((o) => <option key={o.variantId} value={o.variantId}>{o.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${field}-r`} className="block text-xs font-medium text-neutral-600">Why? (e.g. too small)</label>
        <input id={`${field}-r`} required minLength={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2" />
      </div>
      <p className="text-xs text-neutral-500">Same price, nothing to pay. The courier brings the new one and collects this one (in this demo, in about 3 minutes).</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button disabled={busy || !variantId || reason.trim().length < 2} className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-white disabled:opacity-40">
          {busy ? 'Starting…' : 'Start exchange'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-neutral-300 px-4 py-2 text-sm">Cancel</button>
      </div>
    </form>
  )
}
