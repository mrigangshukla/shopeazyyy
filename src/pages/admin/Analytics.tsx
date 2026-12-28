// /admin/analytics: sales, top products, what customers asked Sylvie for, and how often she solved
// it without a human (a chat with no ticket from it).
import { useState } from 'react'
import { useApi } from '../../lib/useApi.ts'
import { Card } from './ui.tsx'
import { useTitle } from '../../lib/title.ts'

interface Data {
  days: number
  daily: { day: string; orders: number; revenue: number }[]
  top: { id: string; name: string; units: number; revenue: number }[]
  tools: { tool: string; n: number }[]
  conversations: number
  handed_over: number
  /** Chats where the customer seemed upset, and how many of those got a high-priority ticket. */
  upset: number
  upset_ticketed: number
}

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

/** What each tool means to a person reading the dashboard. */
const TOPIC: Record<string, string> = {
  get_order: 'Order status & tracking', list_orders: 'Finding their orders', verify_order: 'Guest identity check',
  cancel_items: 'Cancellations', return_item: 'Returns', exchange_item: 'Exchanges',
  search_products: 'Finding products', get_product: 'Product questions', payment_issues: 'Payment problems',
  add_to_cart: 'Adding to cart', delivery_estimate: 'Delivery estimates', create_ticket: 'Handed to the team',
  list_tickets: 'Ticket updates', request_password_reset: 'Forgotten password', confirm_action: 'Confirming an action',
  look_at_photo: 'Photo search', add_to_wishlist: 'Saving to wishlist', get_wishlist: 'Checking their wishlist', search_help: 'Help Center answers', compare_products: 'Comparing products',
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-[20px] border border-neutral-200 bg-white p-4">
      <p className="text-xs text-neutral-600">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
      {note && <p className="mt-0.5 text-xs text-neutral-600">{note}</p>}
    </div>
  )
}

export function Analytics() {
  useTitle('Analytics · Admin')
  const [days, setDays] = useState(30)
  const { data, error } = useApi<Data>(`admin/analytics?days=${days}`)
  const [table, setTable] = useState(false)
  if (error) return <p className="text-red-700">{error.message}</p>

  const revenue = data?.daily.reduce((s, d) => s + d.revenue, 0) ?? 0
  const orders = data?.daily.reduce((s, d) => s + d.orders, 0) ?? 0
  const peak = Math.max(1, ...(data?.daily.map((d) => d.revenue) ?? [1]))
  const solved = data && data.conversations ? Math.round(((data.conversations - data.handed_over) / data.conversations) * 100) : null
  const topics = (data?.tools ?? []).filter((t) => t.tool !== 'confirm_action').slice(0, 8)
  const topicMax = Math.max(1, ...topics.map((t) => t.n))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto page-title">Analytics</h1>
        {[7, 30, 90].map((d) => (
          <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`rounded-full px-4 py-1.5 text-sm ${days === d ? 'bg-ink text-white' : 'border border-neutral-300 bg-white'}`}>{d} days</button>
        ))}
      </div>
      {!data ? <p className="text-neutral-600">Loading…</p> : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Sales" value={rupees(revenue)} note="not counting cancelled orders" />
            <Stat label="Orders" value={orders.toLocaleString('en-IN')} />
            <Stat label="Chats with Sylvie" value={data.conversations.toLocaleString('en-IN')} note="with at least one reply logged" />
            <Stat label="Solved without a human" value={solved === null ? '—' : `${solved}%`} note={`${data.handed_over} handed to the team`} />
            <Stat label="Upset customers" value={data.upset.toLocaleString('en-IN')} note={`${data.upset_ticketed} got a high-priority ticket`} />
          </div>

          <Card title="Sales per day (IST)" action={<button onClick={() => setTable((t) => !t)} className="text-sm underline">{table ? 'Show chart' : 'Show table'}</button>}>
            {table ? (
              <div className="max-h-80 overflow-y-auto">
                <table className="w-full text-sm tabular-nums">
                  <thead className="text-left text-xs text-neutral-600"><tr><th className="py-1">Day</th><th className="text-right">Orders</th><th className="text-right">Sales</th></tr></thead>
                  <tbody>{data.daily.map((d) => <tr key={d.day} className="border-t border-neutral-100"><td className="py-1">{dayLabel(d.day)}</td><td className="text-right">{d.orders}</td><td className="text-right">{rupees(d.revenue)}</td></tr>)}</tbody>
                </table>
              </div>
            ) : (
              <div>
                <div className="flex h-44 items-end gap-[2px] border-b border-neutral-300" role="img" aria-label={`Sales per day over ${days} days; the most in one day was ${rupees(peak)}. Use "Show table" for the numbers.`}>
                  {data.daily.map((d) => (
                    <div key={d.day} className="group relative flex h-full flex-1 items-end">
                      <div className="w-full rounded-t-[4px] bg-ink group-hover:bg-neutral-500" style={{ height: `${(d.revenue / peak) * 100}%`, minHeight: d.revenue ? 2 : 0 }} />
                      <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-2 py-1 text-xs text-white group-hover:block">
                        {dayLabel(d.day)}: {rupees(d.revenue)} · {d.orders} orders
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-1 flex justify-between text-xs text-neutral-600"><span>{dayLabel(data.daily[0].day)}</span><span>peak {rupees(peak)}</span><span>{dayLabel(data.daily[data.daily.length - 1].day)}</span></div>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card title="Top products">
              {data.top.length === 0 ? <p className="text-sm text-neutral-600">No orders in this period.</p> : (
                <table className="w-full text-sm tabular-nums">
                  <thead className="text-left text-xs text-neutral-600"><tr><th className="py-1">Product</th><th className="text-right">Units</th><th className="text-right">Sales</th></tr></thead>
                  <tbody>{data.top.map((p) => <tr key={p.id} className="border-t border-neutral-100"><td className="max-w-0 truncate py-1.5 pr-2">{p.name}</td><td className="text-right">{p.units}</td><td className="text-right">{rupees(p.revenue)}</td></tr>)}</tbody>
                </table>
              )}
            </Card>
            <Card title="What customers needed from Sylvie">
              {topics.length === 0 ? <p className="text-sm text-neutral-600">No chats in this period.</p> : (
                <ul className="space-y-2 text-sm">
                  {topics.map((t) => (
                    <li key={t.tool} title={`${t.n} times`}>
                      <div className="flex justify-between"><span>{TOPIC[t.tool] ?? t.tool}</span><span className="tabular-nums text-neutral-600">{t.n}</span></div>
                      <div className="mt-1 h-2 rounded-r-[4px] bg-ink" style={{ width: `${(t.n / topicMax) * 100}%` }} />
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-neutral-600">Counted from the tools Sylvie used in each reply.</p>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
