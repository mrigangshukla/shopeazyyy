// /admin/customers: find a customer and see what Sylvie sees: their persona, orders (with a
// button to move an order to its next step now), tickets and chats. Emails are masked.
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import type { PersonaData } from '../../../shared/persona.ts'
import { api, ApiError } from '../../lib/api.ts'
import { formatINR } from '../../lib/format.ts'
import { STATUS_TEXT, type OrderStatus } from '../../lib/orders.ts'
import { useApi } from '../../lib/useApi.ts'
import { btn, when } from './format.ts'
import { Card, Chip } from './ui.tsx'
import { useTitle } from '../../lib/title.ts'

interface Row { id: string; username: string; name: string | null; email: string; is_demo: boolean; created_at: string; orders: number; last_chat: string | null }

export function Customers() {
  useTitle('Customers · Admin')
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const { data, error } = useApi<{ customers: Row[] }>(`admin/customers?q=${encodeURIComponent(q)}`)
  return (
    <Card title="Customers" action={
      <form onSubmit={(e) => { e.preventDefault(); setQ(text.trim()) }} className="flex gap-2">
        <label htmlFor="cq" className="sr-only">Search customers</label>
        <input id="cq" value={text} onChange={(e) => setText(e.target.value)} placeholder="Username, name or ID" className="rounded-xl border border-neutral-300 px-2 py-1 text-sm" />
        <button className={btn}>Search</button>
      </form>
    }>
      {error && <p className="text-red-700">{error.message}</p>}
      <ul className="divide-y divide-neutral-100">
        {data?.customers.map((u) => (
          <li key={u.id}>
            <Link to={`/admin/customers/${u.id}`} className="flex flex-wrap items-center gap-3 py-3 text-sm hover:bg-neutral-50">
              <span className="w-14 text-neutral-600">{u.id}</span>
              <span className="min-w-0 flex-1"><strong className="font-medium">{u.username}</strong> {u.name && <span className="text-neutral-600">· {u.name}</span>}<br /><span className="text-xs text-neutral-600">{u.email}</span></span>
              {u.is_demo && <Chip tone="dark">demo</Chip>}
              <span className="w-20 text-neutral-600">{u.orders} orders</span>
              <span className="w-36 text-right text-xs text-neutral-600">last chat {when(u.last_chat)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {data && !data.customers.length && <p className="py-4 text-sm text-neutral-600">No one matches.</p>}
    </Card>
  )
}

interface Detail {
  customer: { id: string; username: string; name: string | null; email: string; is_demo: boolean; wallet_balance: number; persona_learning: boolean; created_at: string }
  persona: { data: PersonaData; updated_at: string } | null
  orders: { id: string; total: number; paymentMethod: string; placedAt: string; status: OrderStatus }[]
  tickets: { id: string; subject: string; status: string; priority: string; updated_at: string }[]
  conversations: { id: string; channel: string; summary: string | null; started_at: string }[]
}

export function Customer() {
  const { id } = useParams()
  useTitle('Customer · Admin')
  const { data, error, refetch } = useApi<Detail>(`admin/customers/${id}`)
  const [note, setNote] = useState('')
  if (error) return <p className="text-red-700">{error.message}</p>
  if (!data) return <p className="text-neutral-600">Loading…</p>
  const c = data.customer
  const p = data.persona?.data

  async function advance(orderId: string) {
    setNote('')
    try {
      const r = await api<{ status: OrderStatus }>(`admin/orders/${orderId}/advance`, { method: 'POST', body: {} })
      setNote(`${orderId} is now: ${STATUS_TEXT[r.status]}.`)
      refetch()
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : 'Could not move it.')
    }
  }

  return (
    <div className="space-y-4">
      <Link to="/admin/customers" className="text-sm text-neutral-600 hover:text-ink">← Customers</Link>
      <h1 className="text-2xl font-bold break-words">{c.name ?? c.username} <span className="text-base font-normal text-neutral-600">{c.username} · {c.id} · {c.email}</span></h1>
      <p className="text-sm text-neutral-600">
        {c.is_demo ? 'Shared demo account. ' : ''}Joined {when(c.created_at)} · wallet {formatINR(c.wallet_balance)} · Sylvie learning from chats: {c.persona_learning ? 'on' : 'off'}
      </p>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="What Sylvie knows">
          {p ? (
            <dl className="space-y-1.5 text-sm">
              <Fact k="Sizes" v={Object.entries(p.shopping.sizes).map(([k, v]) => `${k} ${v}`).join(', ')} />
              <Fact k="Colours" v={p.shopping.favourite_colors.join(', ')} />
              <Fact k="Categories" v={p.shopping.favourite_categories.join(', ')} />
              <Fact k="Brands" v={p.shopping.favourite_brands.join(', ')} />
              <Fact k="Style" v={p.shopping.style_notes.join('; ')} />
              <Fact k="Budget" v={p.shopping.usual_budget ? formatINR(p.shopping.usual_budget) : ''} />
              <Fact k="Talks" v={`${p.communication.language}, ${p.communication.reply_length} replies, prefers ${p.communication.preferred_channel}`} />
              <div className="flex gap-2"><dt className="w-24 shrink-0 text-neutral-600">Past issues</dt><dd>{p.support.past_issues.length ? <ul className="list-disc space-y-0.5 pl-4">{p.support.past_issues.map((x) => <li key={x}>{x}</li>)}</ul> : '—'}</dd></div>
              <Fact k="Mood" v={[p.support.satisfaction, ...p.support.frustration_flags].join('; ')} />
              <p className="pt-1 text-xs text-neutral-600">Updated {when(data.persona?.updated_at)}</p>
            </dl>
          ) : <p className="text-sm text-neutral-600">Nothing yet.</p>}
        </Card>
        <Card title={`Orders (${data.orders.length})`}>
          {note && <p role="status" className="mb-2 text-sm text-emerald-800">{note}</p>}
          <ul className="divide-y divide-neutral-100 text-sm">
            {data.orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="w-28 font-medium">{o.id}</span>
                <span className="w-20">{formatINR(o.total)}</span>
                <span className="flex-1 text-neutral-600">{STATUS_TEXT[o.status]} · {when(o.placedAt)}</span>
                {o.status !== 'delivered' && o.status !== 'cancelled' && <button onClick={() => void advance(o.id)} className={btn}>Next step now</button>}
              </li>
            ))}
          </ul>
          {!data.orders.length && <p className="text-sm text-neutral-600">No orders.</p>}
        </Card>
        <Card title={`Tickets (${data.tickets.length})`}>
          <ul className="space-y-1 text-sm">
            {data.tickets.map((t) => <li key={t.id}><Link to={`/admin/tickets/${t.id}`} className="hover:underline">{t.id} {t.subject}</Link> <Chip>{t.status}</Chip></li>)}
          </ul>
          {!data.tickets.length && <p className="text-sm text-neutral-600">None.</p>}
        </Card>
        <Card title={`Chats (${data.conversations.length})`}>
          <ul className="space-y-2 text-sm">
            {data.conversations.map((v) => (
              <li key={v.id}><Link to={`/admin/conversations/${v.id}`} className="hover:underline"><span className="text-xs text-neutral-600">{when(v.started_at)} · {v.channel}</span><br />{v.summary ?? 'No summary yet'}</Link></li>
            ))}
          </ul>
          {!data.conversations.length && <p className="text-sm text-neutral-600">None.</p>}
        </Card>
      </div>
    </div>
  )
}

function Fact({ k, v }: { k: string; v: string }) {
  return <div className="flex gap-2"><dt className="w-24 shrink-0 text-neutral-600">{k}</dt><dd>{v || '—'}</dd></div>
}
