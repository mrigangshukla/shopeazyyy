// /admin/conversations/:id: a conversation step by step: what the customer wrote, each tool Sylvie
// called with its arguments and result, which AIs were tried for each reply, and the actions she
// proposed (and whether the customer said yes).
import { Fragment } from 'react'
import { Link, useParams } from 'react-router'
import { useApi } from '../../lib/useApi.ts'
import { Attempts, type Attempt } from './Calls.tsx'
import { outcomeTone, when } from './format.ts'
import { Card, Chip } from './ui.tsx'
import { useTitle } from '../../lib/title.ts'

interface Msg { id: number; role: string; content: string; tool_calls: { id: string; function: { name: string; arguments: string } }[] | null; tool_call_id: string | null; provider: string | null; model: string | null; turn_id: number | null; created_at: string }
interface TurnRow { id: number; created_at: string; provider: string | null; model: string | null; fallback_reason: string | null; tools: string[]; latency_ms: number | null; outcome: string; attempts: Attempt[] }
interface Action { id: string; turn_id: number; kind: string; summary: string; status: string; result: unknown; created_at: string; decided_at: string | null }
interface Data {
  conversation: { id: string; channel: string; topic: string | null; summary: string | null; started_at: string; updated_at: string | null; verified_orders: string[]; user_id: string | null; username: string | null; email: string | null }
  messages: Msg[]; turns: TurnRow[]; actions: Action[]
}

const pretty = (s: string) => {
  try { return JSON.stringify(JSON.parse(s), null, 2) } catch { return s }
}

export function Replay() {
  const { id } = useParams()
  useTitle('Conversation replay · Admin')
  const { data, error } = useApi<Data>(`admin/conversations/${id}`)
  if (error) return <p className="text-red-700">{error.message}</p>
  if (!data) return <p className="text-neutral-600">Loading…</p>
  const c = data.conversation
  const turns = new Map(data.turns.map((t) => [t.id, t]))
  const toolName = new Map(data.messages.flatMap((m) => (m.tool_calls ?? []).map((t) => [t.id, t.function.name] as const)))
  // A turn's summary goes after the last message it wrote.
  const lastOfTurn = new Map<number, number>()
  for (const m of data.messages) if (m.turn_id !== null) lastOfTurn.set(m.turn_id, m.id)
  const shownTurns = new Set(lastOfTurn.keys())

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        <Link to="/admin" className="text-sm text-neutral-600 hover:text-ink">← Call log</Link>
        <h1 className="text-2xl font-bold break-words">{c.topic ?? 'Conversation'} <span className="text-base font-normal text-neutral-600">{c.id}</span></h1>
        {data.messages.map((m) => {
          const turn = m.turn_id !== null && lastOfTurn.get(m.turn_id) === m.id ? turns.get(m.turn_id) : undefined
          return (
            <Fragment key={m.id}>
              <MessageView m={m} toolName={m.tool_call_id ? toolName.get(m.tool_call_id) : undefined} />
              {turn && <TurnView turn={turn} actions={data.actions.filter((a) => a.turn_id === turn.id)} />}
            </Fragment>
          )
        })}
        {data.turns.filter((t) => !shownTurns.has(t.id)).map((t) => <TurnView key={t.id} turn={t} actions={data.actions.filter((a) => a.turn_id === t.id)} />)}
      </div>
      <aside className="space-y-3">
        <Card title="About">
          <dl className="space-y-1 text-sm">
            <div><dt className="inline text-neutral-600">Customer: </dt><dd className="inline">{c.user_id ? <Link to={`/admin/customers/${c.user_id}`} className="underline">{c.username}</Link> : 'guest'} {c.email && <span className="text-neutral-600">({c.email})</span>}</dd></div>
            <div><dt className="inline text-neutral-600">Channel: </dt><dd className="inline">{c.channel}</dd></div>
            <div><dt className="inline text-neutral-600">Started: </dt><dd className="inline">{when(c.started_at)}</dd></div>
            <div><dt className="inline text-neutral-600">Last message: </dt><dd className="inline">{when(c.updated_at)}</dd></div>
            {c.verified_orders.length > 0 && <div><dt className="inline text-neutral-600">Verified orders: </dt><dd className="inline">{c.verified_orders.join(', ')}</dd></div>}
          </dl>
          {c.summary && <p className="mt-3 rounded-xl bg-neutral-50 p-2 text-sm">{c.summary}</p>}
        </Card>
        <Card title={`Actions (${data.actions.length})`}>
          {data.actions.length ? (
            <ul className="space-y-2 text-sm">
              {data.actions.map((a) => <li key={a.id}><Chip tone={a.status === 'done' ? 'green' : a.status === 'failed' ? 'red' : 'grey'}>{a.status}</Chip> <strong className="font-medium">{a.kind}</strong><p className="text-neutral-600">{a.summary}</p></li>)}
            </ul>
          ) : <p className="text-sm text-neutral-600">None.</p>}
        </Card>
      </aside>
    </div>
  )
}

function MessageView({ m, toolName }: { m: Msg; toolName?: string }) {
  if (m.role === 'customer') {
    return <div className="ml-auto max-w-[85%] rounded-2xl bg-ink px-4 py-2 text-sm text-white"><p className="text-xs text-neutral-400">Customer · {when(m.created_at)}</p><p className="whitespace-pre-wrap">{m.content}</p></div>
  }
  if (m.role === 'tool') {
    return (
      <details className="max-w-[85%] rounded-xl border border-dashed border-neutral-300 bg-white px-3 py-2 text-xs">
        <summary className="cursor-pointer text-neutral-600">Result of <strong>{toolName ?? 'tool'}</strong></summary>
        <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap">{pretty(m.content)}</pre>
      </details>
    )
  }
  return (
    <div className="max-w-[85%] space-y-2">
      {m.content && <div className="rounded-2xl bg-white px-4 py-2 text-sm shadow-sm"><p className="text-xs text-neutral-600">{m.role === 'admin' ? 'Admin' : 'Sylvie'}{m.model ? ` · ${m.model}` : ''}</p><p className="whitespace-pre-wrap">{m.content}</p></div>}
      {m.tool_calls?.map((t) => (
        <div key={t.id} className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs">
          Calls <strong>{t.function.name}</strong>
          <pre className="mt-1 whitespace-pre-wrap text-neutral-700">{pretty(t.function.arguments)}</pre>
        </div>
      ))}
    </div>
  )
}

function TurnView({ turn, actions }: { turn: TurnRow; actions: Action[] }) {
  return (
    <div className="flex flex-wrap items-start gap-3 rounded-xl bg-neutral-100 px-3 py-2 text-xs text-neutral-700">
      <Chip tone={outcomeTone(turn.outcome)}>{turn.outcome}</Chip>
      <span>{turn.provider ?? 'no AI'}{turn.latency_ms ? ` · ${(turn.latency_ms / 1000).toFixed(1)} s` : ''}</span>
      <Attempts attempts={turn.attempts} />
      {turn.fallback_reason && <span className="text-amber-800">fell back: {turn.fallback_reason}</span>}
      {actions.map((a) => <span key={a.id}>proposed <strong>{a.kind}</strong> ({a.status})</span>)}
    </div>
  )
}
