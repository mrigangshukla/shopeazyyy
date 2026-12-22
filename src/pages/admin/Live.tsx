// Live: chats happening now. Pick one to watch it update, join to take over from Sylvie, reply, and
// hand back. Lists refresh every 10 s; an open chat every 3 s (shared/live.ts: no sockets on Netlify).
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import type { ChatMessage } from '../../../shared/chat.ts'
import { LIVE_POLL_MS, LIVE_WINDOW_MINUTES, type LiveState } from '../../../shared/live.ts'
import { api, ApiError } from '../../lib/api.ts'
import { btn, btnDark, when } from './format.ts'
import { Card, Chip } from './ui.tsx'

interface Row { id: string; channel: string; username: string | null; topic: string | null; updated_at: string; last_message: string | null; upset: boolean; live: LiveState }
interface Detail { id: string; channel: string; topic: string | null; username: string | null; verified_orders: string[]; live: LiveState; messages: ChatMessage[] }

const LIST_MS = 10_000

function StateChip({ live }: { live: LiveState }) {
  if (live === 'waiting') return <Chip tone="amber">wants a person</Chip>
  if (live === 'human') return <Chip tone="dark">team has it</Chip>
  return <Chip>Sylvie</Chip>
}

/** Calls `fn` now and every `ms` while mounted (and `on`). */
function useEvery(fn: () => void, ms: number, on = true) {
  const ref = useRef(fn)
  useEffect(() => { ref.current = fn })
  useEffect(() => {
    if (!on) return
    ref.current()
    const t = setInterval(() => ref.current(), ms)
    return () => clearInterval(t)
  }, [ms, on])
}

export function Live() {
  const { id } = useParams()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    api<{ conversations: Row[] }>('admin/live')
      .then((r) => { setRows(r.conversations); setError('') })
      .catch((e: ApiError) => setError(e.message))
  }, [])
  useEvery(load, LIST_MS)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl">Live chats</h1>
        <p className="text-sm text-neutral-600">Chats from the last {LIVE_WINDOW_MINUTES} minutes. Customers who asked for a person come first. While this page (or any admin page) is open, "Talk to a person" in the chat reaches you.</p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card title="Now">
          {!rows ? <p className="text-sm text-neutral-500">Loading…</p> : !rows.length ? <p className="text-sm text-neutral-500">No chats right now.</p> : (
            <ul className="-mx-2 divide-y divide-neutral-100">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link to={`/admin/live/${r.id}`} aria-current={r.id === id ? 'true' : undefined}
                    className={`block rounded-lg px-2 py-2.5 hover:bg-neutral-50 ${r.id === id ? 'bg-neutral-100' : ''}`}>
                    <span className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium">{r.username ?? 'Guest'}</span>
                      <StateChip live={r.live} />
                      {r.upset && <Chip tone="red">upset</Chip>}
                      {r.channel !== 'chat' && <Chip>{r.channel}</Chip>}
                      <span className="ml-auto text-xs text-neutral-500">{when(r.updated_at)}</span>
                    </span>
                    <span className="mt-1 block truncate text-sm text-neutral-600">{r.last_message ?? r.topic ?? '…'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {id ? <Conversation key={id} id={id} onChange={load} /> : <Card><p className="text-sm text-neutral-500">Pick a chat to watch it live.</p></Card>}
      </div>
    </div>
  )
}

function Conversation({ id, onChange }: { id: string; onChange: () => void }) {
  const [d, setD] = useState<Detail | null>(null)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const lastId = useRef(0)
  const list = useRef<HTMLDivElement>(null)

  const merge = useCallback((ms: ChatMessage[], live?: LiveState) => {
    if (ms.length) lastId.current = Math.max(lastId.current, ...ms.map((m) => m.id))
    setD((prev) => {
      if (!prev) return prev
      const seen = new Set(prev.messages.map((m) => m.id))
      return { ...prev, live: live ?? prev.live, messages: [...prev.messages, ...ms.filter((m) => !seen.has(m.id))] }
    })
  }, [])

  const poll = useCallback(() => {
    api<Detail>(`admin/live/${id}?after=${lastId.current}`)
      .then((r) => {
        setError('')
        setD((prev) => prev ?? { ...r, messages: [] })
        merge(r.messages, r.live)
      })
      .catch((e: ApiError) => setError(e.message))
  }, [id, merge])
  useEvery(poll, LIVE_POLL_MS)

  useEffect(() => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }, [d?.messages.length])

  const act = async (path: 'join' | 'leave' | 'message', body: object = {}) => {
    setBusy(true)
    setError('')
    try {
      const r = await api<{ message: ChatMessage }>(`admin/live/${id}/${path}`, { body })
      merge([r.message], path === 'join' ? 'human' : path === 'leave' ? 'sylvie' : undefined)
      if (path === 'message') setText('')
      onChange()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim()) void act('message', { text })
  }

  if (!d) return <Card>{error ? <p role="alert" className="text-sm text-red-700">{error}</p> : <p className="text-sm text-neutral-500">Loading…</p>}</Card>
  const mine = d.live === 'human'
  return (
    <Card
      title={`${d.username ?? 'Guest'} · ${d.channel}`}
      action={
        <span className="flex items-center gap-2">
          <StateChip live={d.live} />
          <Link to={`/admin/conversations/${d.id}`} className="text-sm underline underline-offset-2">Replay</Link>
        </span>
      }
    >
      {d.verified_orders.length > 0 && <p className="mb-2 text-xs text-neutral-500">Proved they own: {d.verified_orders.join(', ')}</p>}
      <div ref={list} className="max-h-[55vh] space-y-2 overflow-y-auto rounded-lg bg-neutral-50 p-3" aria-live="polite">
        {d.messages.map((m) => (
          <div key={m.id} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.role === 'customer' ? 'ml-auto bg-ink text-white' : m.role === 'admin' ? 'border border-amber-300 bg-amber-50' : 'bg-white'}`}>
            <span className={`block text-xs ${m.role === 'customer' ? 'text-neutral-300' : 'text-neutral-500'}`}>
              {m.role === 'customer' ? 'Customer' : m.role === 'admin' ? 'Team' : 'Sylvie'} · {when(m.at)}
            </span>
            <span className="whitespace-pre-wrap">{m.content}</span>
          </div>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      {mine ? (
        <form onSubmit={submit} className="mt-3 space-y-2">
          <label htmlFor="live-reply" className="sr-only">Reply to the customer</label>
          <textarea id="live-reply" rows={3} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) void act('message', { text }) } }}
            placeholder="Write to the customer… (Enter sends, Shift+Enter for a new line)" className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
          <div className="flex flex-wrap gap-2">
            <button disabled={busy || !text.trim()} className={btnDark}>Send</button>
            <button type="button" disabled={busy} onClick={() => void act('leave')} className={btn}>Hand back to Sylvie</button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button disabled={busy} onClick={() => void act('join')} className={btnDark}>Join and take over</button>
          <span className="text-xs text-neutral-500">Sylvie stops answering until you hand back. The customer sees that a team member joined.</span>
        </div>
      )}
    </Card>
  )
}
