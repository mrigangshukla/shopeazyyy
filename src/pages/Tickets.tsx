// "My tickets": tickets Sylvie opened for the customer, and each ticket's conversation with the team.
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { useAuth } from '../auth/context.ts'
import { api, ApiError } from '../lib/api.ts'
import { time } from '../lib/orders.ts'
import { useApi } from '../lib/useApi.ts'
import { NotFound } from './NotFound.tsx'

type Status = 'open' | 'answered' | 'closed'
interface TicketSummary { id: string; subject: string; status: Status; priority: string; orderId: string | null; createdAt: string; updatedAt: string; lastFrom: 'sylvie' | 'customer' | 'team' }
interface TicketData extends Omit<TicketSummary, 'lastFrom'> {
  conversationId: string | null
  messages: { id: string; author: 'sylvie' | 'customer' | 'team'; body: string; createdAt: string }[]
}

const STATUS: Record<Status, { text: string; chip: string }> = {
  open: { text: 'Waiting for the team', chip: 'bg-saffron/20 text-ink' },
  answered: { text: 'Team replied', chip: 'bg-green-100 text-green-900' },
  closed: { text: 'Closed', chip: 'bg-mist text-neutral-600' },
}

function useSignedIn(next: string) {
  const { user, loading } = useAuth()
  return { user, loading, redirect: !loading && !user ? <Navigate to={`/signin?next=${next}`} replace /> : null }
}

export function Tickets() {
  const { user, loading, redirect } = useSignedIn('/tickets')
  const { data, error } = useApi<{ tickets: TicketSummary[] }>(user ? 'tickets' : null)
  if (loading) return null
  if (redirect) return redirect

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <p className="text-xs uppercase tracking-[0.3em] text-saffron-dark">Your account</p>
      <h1 className="mt-2 font-display text-4xl font-light">My tickets</h1>
      <p className="mt-2 text-sm text-neutral-600">When Sylvie can't sort something out, she opens a ticket for our team. Their replies appear here, and Sylvie can read them too.</p>

      {error && <p className="mt-8 text-red-700">{error.message}</p>}
      {!data && !error && <p className="mt-8 text-neutral-500">Loading…</p>}
      {data && !data.tickets.length && (
        <div className="mt-8 rounded-2xl bg-mist p-8 text-center text-sm text-neutral-600">No tickets. If something goes wrong with an order, ask Sylvie first.</div>
      )}
      <ul className="mt-6 space-y-3">
        {data?.tickets.map((t) => (
          <li key={t.id}>
            <Link to={`/tickets/${t.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 p-5 hover:border-ink">
              <div className="min-w-0">
                <p className="truncate font-medium">{t.subject}</p>
                <p className="text-xs text-neutral-500">
                  {t.id}{t.orderId ? ` · order ${t.orderId}` : ''} · updated {time(t.updatedAt)}{t.priority === 'high' ? ' · high priority' : ''}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS[t.status].chip}`}>{STATUS[t.status].text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

const AUTHOR = { sylvie: 'Sylvie (summary)', customer: 'You', team: 'ShopEazyyy team' } as const

export function Ticket() {
  const { id } = useParams()
  const { user, loading, redirect } = useSignedIn(`/tickets/${id}`)
  const { data, error } = useApi<{ ticket: TicketData }>(user ? `tickets/${id}` : null)
  const [ticket, setTicket] = useState<TicketData | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  if (loading) return null
  if (redirect) return redirect
  if (error?.status === 404) return <NotFound />
  // After sending, the reply holds the newest copy (only for this ticket, if the page moved on).
  const t = (ticket?.id === id ? ticket : null) ?? data?.ticket
  if (!t) return <p className="mx-auto max-w-3xl px-4 py-16 text-neutral-500">{error?.message ?? 'Loading…'}</p>

  const run = async (path: string, body?: unknown) => {
    setBusy(true)
    setProblem(null)
    try {
      const r = await api<{ ticket: TicketData }>(`tickets/${t.id}/${path}`, { method: 'POST', body: body ?? {} })
      setTicket(r.ticket)
      return true
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.')
      return false
    } finally {
      setBusy(false)
    }
  }
  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (text.trim() && (await run('messages', { body: text }))) setText('')
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link to="/tickets" className="text-sm text-neutral-600 hover:underline">← My tickets</Link>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-neutral-500">Ticket {t.id}{t.orderId && <> · order <Link to={`/orders/${t.orderId}`} className="underline">{t.orderId}</Link></>}</p>
          <h1 className="mt-1 font-display text-3xl font-light">{t.subject}</h1>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS[t.status].chip}`}>{STATUS[t.status].text}</span>
      </div>

      <ol className="mt-8 space-y-4">
        {t.messages.map((m) => (
          <li key={m.id} className={`rounded-2xl p-4 text-sm ${m.author === 'customer' ? 'ml-8 bg-ink text-paper' : m.author === 'team' ? 'mr-8 border border-neutral-200' : 'mr-8 bg-mist'}`}>
            <p className={`text-xs font-medium ${m.author === 'customer' ? 'text-neutral-400' : 'text-neutral-500'}`}>{AUTHOR[m.author]} · {time(m.createdAt)}</p>
            <p className="mt-1 whitespace-pre-wrap leading-relaxed">{m.body}</p>
          </li>
        ))}
      </ol>
      {t.status === 'open' && t.messages.every((m) => m.author !== 'team') && (
        <p className="mt-4 text-sm text-neutral-500">Our team hasn't replied yet. You'll see their answer here.</p>
      )}

      <form onSubmit={send} className="mt-8 space-y-3">
        <label htmlFor="ticket-reply" className="text-sm font-medium">{t.status === 'closed' ? 'Write to reopen this ticket' : 'Add a message'}</label>
        <textarea
          id="ticket-reply" rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
          className="w-full rounded-xl border border-neutral-300 bg-mist p-3 text-sm outline-none focus:border-ink focus:bg-paper"
        />
        {problem && <p className="text-sm text-red-700" role="alert">{problem}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !text.trim()} className="rounded-full bg-ink px-5 py-2 text-sm font-medium text-paper disabled:opacity-40">Send</button>
          {t.status !== 'closed' && (
            <button type="button" disabled={busy} onClick={() => void run('close')} className="rounded-full border border-neutral-300 px-5 py-2 text-sm hover:border-ink disabled:opacity-40">
              Close ticket (it's sorted)
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
