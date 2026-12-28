// "My orders": every order of the signed-in customer, newest first, with a filter by state.
import { useState } from 'react'
import { Link, Navigate } from 'react-router'
import { sized } from '../../shared/images.ts'
import { useAuth } from '../auth/context.ts'
import { formatINR } from '../lib/format.ts'
import { date, STATUS_TEXT, type OrderStatus, type OrderSummary } from '../lib/orders.ts'
import { useApi } from '../lib/useApi.ts'
import { useTitle } from '../lib/title.ts'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'On the way' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'cancelled', label: 'Cancelled' },
] as const
type Filter = (typeof FILTERS)[number]['id']

const matches = (s: OrderStatus, f: Filter) => f === 'all' || (f === 'active' ? s !== 'delivered' && s !== 'cancelled' : s === f)

const CHIP: Record<OrderStatus, string> = {
  placed: 'bg-mist text-ink',
  shipped: 'bg-neutral-200 text-ink',
  out_for_delivery: 'bg-ink text-paper',
  delivered: 'bg-green-100 text-green-900',
  cancelled: 'bg-red-50 text-red-800',
}

export function Orders() {
  useTitle('My orders')
  const { user, loading: authLoading } = useAuth()
  const { data, error, loading } = useApi<{ orders: OrderSummary[] }>(user ? 'orders' : null)
  const [filter, setFilter] = useState<Filter>('all')

  if (authLoading) return null
  if (!user) return <Navigate to="/signin?next=/orders" replace />

  const orders = data?.orders ?? []
  const shown = orders.filter((o) => matches(o.status, filter))
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <nav className="text-sm text-neutral-500" aria-label="Breadcrumb"><Link to="/account" className="hover:text-ink">Your account</Link> / <span className="text-ink">My orders</span></nav>
      <h1 className="page-title mt-3">My orders</h1>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Show orders">
        {FILTERS.map((f) => (
          <button
            key={f.id} onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
            className={`rounded-full px-4 py-1.5 text-sm ${filter === f.id ? 'bg-ink text-paper' : 'border border-neutral-300 hover:border-ink'}`}
          >
            {f.label}
            {data && <span className="ml-1.5 opacity-60">{orders.filter((o) => matches(o.status, f.id)).length}</span>}
          </button>
        ))}
      </div>

      {loading && !data && <p className="mt-10 text-neutral-500">Loading your orders…</p>}
      {error && <p className="mt-10 text-red-700">{error.message}</p>}
      {data && !orders.length && (
        <div className="mt-10 rounded-[20px] bg-mist p-8 text-center">
          <p className="text-2xl font-bold">No orders yet.</p>
          <Link to="/shop" className="mt-4 inline-block rounded-full bg-ink px-5 py-2 text-sm font-medium text-paper">Start shopping</Link>
        </div>
      )}
      {data && orders.length > 0 && !shown.length && <p className="mt-10 text-neutral-500">No orders here.</p>}

      <ul className="mt-6 space-y-4">
        {shown.map((o) => {
          const count = o.items.reduce((n, i) => n + i.qty, 0)
          return (
            <li key={o.id}>
              <Link to={`/orders/${o.id}`} className="block rounded-[20px] border border-neutral-200 p-5 hover:border-ink">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold">{o.id}</p>
                    <p className="text-xs text-neutral-500">Placed {date(o.placedAt)} · {count} {count === 1 ? 'item' : 'items'} · {formatINR(o.total)}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-medium ${CHIP[o.status]}`}>{STATUS_TEXT[o.status]}</span>
                </div>
                <div className="mt-4 flex items-center gap-3">
                  {o.items.slice(0, 4).map((i, n) => (
                    <img key={n} src={sized(i.image, 120)} alt="" className="h-16 w-16 rounded-xl bg-mist object-cover" loading="lazy" />
                  ))}
                  {o.items.length > 4 && <span className="text-sm text-neutral-500">+{o.items.length - 4} more</span>}
                  <p className="ml-2 line-clamp-2 min-w-0 flex-1 text-sm text-neutral-700">{o.items.map((i) => i.name).join(', ')}</p>
                </div>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
