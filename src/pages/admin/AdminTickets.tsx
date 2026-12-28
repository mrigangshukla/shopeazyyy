// /admin/tickets: tickets Sylvie handed over, and the team's replies. A reply shows up on the
// customer's ticket page ("ShopEazyyy team"), and Sylvie reads it when they ask for an update.
import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api, ApiError } from '../../lib/api.ts'
import { useApi } from '../../lib/useApi.ts'
import { btn, btnDark, when } from './format.ts'
import { Card, Chip } from './ui.tsx'
import { useTitle } from '../../lib/title.ts'

interface Row { id: string; subject: string; status: string; priority: string; source: string; kind: string; order_id: string | null; created_at: string; updated_at: string; username: string | null; last_from: string | null }
const STATUSES = ['open', 'answered', 'closed', 'all']
const statusTone = (s: string) => (s === 'open' ? 'amber' : s === 'answered' ? 'green' : 'grey') as 'amber' | 'green' | 'grey'

export function AdminTickets() {
  useTitle('Tickets · Admin')
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? 'open'
  const { data, error } = useApi<{ tickets: Row[] }>(`admin/tickets?status=${status}`)
  return (
    <Card title="Tickets" action={
      <div className="flex flex-wrap gap-1">
        {STATUSES.map((s) => <button key={s} onClick={() => setParams({ status: s })} className={s === status ? btnDark : btn}>{s}</button>)}
      </div>
    }>
      {error && <p className="text-red-700">{error.message}</p>}
      <ul className="divide-y divide-neutral-100">
        {data?.tickets.map((t) => (
          <li key={t.id}>
            <Link to={`/admin/tickets/${t.id}`} className="flex flex-wrap items-center gap-2 py-3 hover:bg-neutral-50">
              <span className="w-16 text-sm text-neutral-600">{t.id}</span>
              <span className="min-w-0 flex-1 font-medium">{t.subject}</span>
              {t.kind === 'password_reset' && <Chip tone="amber">password</Chip>}
              {t.priority === 'high' && <Chip tone="red">high</Chip>}
              {t.source === 'agents_busy' && <Chip>AI was down</Chip>}
              {t.last_from === 'customer' && t.status !== 'closed' && <Chip tone="dark">customer wrote</Chip>}
              <Chip tone={statusTone(t.status)}>{t.status}</Chip>
              <span className="w-28 text-right text-xs text-neutral-600">{t.username ?? 'guest'} · {when(t.updated_at)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {data && !data.tickets.length && <p className="py-4 text-sm text-neutral-600">No {status === 'all' ? '' : status} tickets.</p>}
    </Card>
  )
}

interface Detail {
  ticket: Row & { summary: string; user_id: string | null; conversation_id: string | null; email: string | null; reset_username: string | null; reset_email: string | null }
  resetMatch: { id: string; username: string; is_demo: boolean } | null
  messages: { id: number; author: string; body: string; created_at: string }[]
}

export function AdminTicket() {
  const { id } = useParams()
  useTitle(`Ticket ${id ?? ''} · Admin`)
  const { data, error, refetch } = useApi<Detail>(`admin/tickets/${id}`)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  if (error) return <p className="text-red-700">{error.message}</p>
  if (!data) return <p className="text-neutral-600">Loading…</p>
  const t = data.ticket

  async function send(e: FormEvent, close: boolean) {
    e.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      await api(`admin/tickets/${t.id}/reply`, { method: 'POST', body: { body: text, close } })
      setText('')
      refetch()
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : 'Could not send.')
    } finally {
      setBusy(false)
    }
  }

  async function resetPassword() {
    setBusy(true)
    setProblem('')
    try {
      await api(`admin/tickets/${t.id}/reset-password`, { method: 'POST', body: {} })
      refetch()
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : 'Could not reset it.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        <Link to="/admin/tickets" className="text-sm text-neutral-600 hover:text-ink">← Tickets</Link>
        <h1 className="text-2xl font-bold break-words">{t.subject}</h1>
        <div className="flex flex-wrap gap-2"><Chip tone={statusTone(t.status)}>{t.status}</Chip>{t.priority === 'high' && <Chip tone="red">high priority</Chip>}</div>
        <div className="rounded-xl bg-white p-4 text-sm shadow-sm"><p className="text-xs text-neutral-600">Sylvie&apos;s summary · {when(t.created_at)}</p><p className="mt-1 whitespace-pre-wrap">{t.summary}</p></div>
        {data.messages.map((m) => (
          <div key={m.id} className={`rounded-xl p-4 text-sm ${m.author === 'team' ? 'ml-8 bg-emerald-50' : 'mr-8 bg-white shadow-sm'}`}>
            <p className="text-xs text-neutral-600">{m.author === 'team' ? 'Team' : 'Customer'} · {when(m.created_at)}</p>
            <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
          </div>
        ))}
        <form onSubmit={(e) => void send(e, false)} className="space-y-2">
          <label htmlFor="reply" className="block text-sm font-medium">Reply as the ShopEazyyy team</label>
          <textarea id="reply" rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-neutral-300 p-3 text-sm" />
          {problem && <p role="alert" className="text-sm text-red-700">{problem}</p>}
          <div className="flex flex-wrap gap-2">
            <button disabled={busy || !text.trim()} className={btnDark}>Send reply</button>
            <button type="button" disabled={busy || !text.trim()} onClick={(e) => void send(e, true)} className={btn}>Send and close</button>
          </div>
          <p className="text-xs text-neutral-600">The customer sees it under My tickets, and Sylvie can read it to them.</p>
        </form>
      </div>
      <aside className="space-y-4">
        {t.kind === 'password_reset' && (
          <Card title="Forgotten password">
            <dl className="space-y-1 text-sm">
              <div><dt className="inline text-neutral-600">Username given: </dt><dd className="inline">{t.reset_username}</dd></div>
              <div><dt className="inline text-neutral-600">Email given: </dt><dd className="inline">{t.reset_email}</dd></div>
            </dl>
            {data.resetMatch ? (
              <>
                <p className="mt-2 text-sm">Matches <Link to={`/admin/customers/${data.resetMatch.id}`} className="underline">{data.resetMatch.username}</Link>{data.resetMatch.is_demo && ' (a demo account: its password stays as it is)'}.</p>
                {!data.resetMatch.is_demo && <button disabled={busy} onClick={() => void resetPassword()} className={`${btnDark} mt-2`}>Set a temporary password</button>}
                <p className="mt-2 text-xs text-neutral-600">It's posted on this ticket, which they open with their PIN, and it signs them out everywhere. Pressing it again makes a new one.</p>
              </>
            ) : <p className="mt-2 text-sm text-neutral-600">No account has both this username and this email. Reply to tell them, without saying which part was wrong.</p>}
          </Card>
        )}
        <Card title="Details">
          <dl className="space-y-1 text-sm">
            <div><dt className="inline text-neutral-600">Customer: </dt><dd className="inline">{t.user_id ? <Link to={`/admin/customers/${t.user_id}`} className="underline">{t.username}</Link> : 'guest'} {t.email && <span className="text-neutral-600">({t.email})</span>}</dd></div>
            {t.order_id && <div><dt className="inline text-neutral-600">Order: </dt><dd className="inline">{t.order_id}</dd></div>}
            <div><dt className="inline text-neutral-600">Raised by: </dt><dd className="inline">{t.source === 'agents_busy' ? 'automatically, when no AI could answer' : 'Sylvie'}</dd></div>
            {t.conversation_id && <div><Link to={`/admin/conversations/${t.conversation_id}`} className="underline">Open the chat</Link></div>}
          </dl>
        </Card>
      </aside>
    </div>
  )
}
