// Admin home: the last 24 hours at a glance, and the call log (every Sylvie reply and which AI
// wrote it, with each attempt and why it fell back).
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../../lib/api.ts'
import { useApi } from '../../lib/useApi.ts'
import { btn, outcomeTone, when } from './format.ts'
import { Card, Chip } from './ui.tsx'
import { useTitle } from '../../lib/title.ts'

interface Overview { byProvider: { provider: string; replies: number }[]; turns: number; fallbacks: number; failures: number; avg_ms: number; conversations: number; tickets: Record<string, number> }
export interface Attempt { provider: string; model: string; ok: boolean; error?: string; detail?: string; ms?: number }
interface Turn {
  id: number; created_at: string; conversation_id: string; channel: string; provider: string | null; model: string | null; fallback_reason: string | null; upset: boolean
  tools: string[]; latency_ms: number | null; outcome: string; attempts: Attempt[]; username: string | null; asked: string
}
interface AiSetting { ai: { force: string | null; simulateDown: string[] } }

export function Calls() {
  useTitle('Call log · Admin')
  const { data: o } = useApi<Overview>('admin/overview')
  const { data: s } = useApi<AiSetting>('admin/settings')
  const [filter, setFilter] = useState({ outcome: '', provider: '' })
  const [turns, setTurns] = useState<Turn[]>([])
  const [more, setMore] = useState(true)
  const [loading, setLoading] = useState(false)

  // The first page whenever the filter changes.
  useEffect(() => {
    let live = true
    void api<{ turns: Turn[] }>(`admin/turns?${new URLSearchParams(filter)}`).then((r) => {
      if (!live) return
      setTurns(r.turns)
      setMore(r.turns.length === 50)
    })
    return () => { live = false }
  }, [filter])

  async function older() {
    setLoading(true)
    const p = new URLSearchParams({ ...filter, before: String(turns.at(-1)?.id ?? '') })
    const r = await api<{ turns: Turn[] }>(`admin/turns?${p}`).finally(() => setLoading(false))
    setTurns([...turns, ...r.turns])
    setMore(r.turns.length === 50)
  }

  const switched = s && (s.ai.force || s.ai.simulateDown.length)
  return (
    <div className="space-y-6">
      {switched ? (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          Switches are on: {s.ai.force ? `only ${s.ai.force} answers` : ''}{s.ai.force && s.ai.simulateDown.length ? '; ' : ''}
          {s.ai.simulateDown.length ? `${s.ai.simulateDown.join(', ')} pretend to be out of quota` : ''}. <Link to="/admin/settings" className="underline">Change</Link>
        </p>
      ) : null}

      {o && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Stat label="Replies (24 h)" value={o.turns} note={`${o.conversations} conversations`} />
          <Stat label="Fell back" value={o.turns ? `${Math.round((o.fallbacks / o.turns) * 100)}%` : '—'} note={`${o.fallbacks} replies`} />
          <Stat label="Failed" value={o.failures} note="no AI could answer" />
          <Stat label="Average reply" value={o.avg_ms ? `${(o.avg_ms / 1000).toFixed(1)} s` : '—'} note="successful replies" />
          <Stat label="Tickets open" value={o.tickets.open ?? 0} note={`${o.tickets.answered ?? 0} answered`} />
          <div className="sm:col-span-2 lg:col-span-5">
            <Card title="Who answered (24 h)">
              {o.byProvider.length ? (
                <ul className="flex flex-wrap gap-4 text-sm">
                  {o.byProvider.map((p) => <li key={p.provider}><strong className="font-medium">{p.provider}</strong> {p.replies}</li>)}
                </ul>
              ) : <p className="text-sm text-neutral-600">No chats in the last 24 hours.</p>}
            </Card>
          </div>
        </div>
      )}

      <Card title="Call log" action={
        <div className="flex flex-wrap gap-2 text-sm">
          <label className="sr-only" htmlFor="f-outcome">Outcome</label>
          <select id="f-outcome" value={filter.outcome} onChange={(e) => setFilter({ ...filter, outcome: e.target.value })} className="rounded-xl border border-neutral-300 px-2 py-1">
            <option value="">All outcomes</option><option value="ok">OK</option><option value="all_failed">All AIs failed</option><option value="error">Error</option>
          </select>
          <label className="sr-only" htmlFor="f-provider">Provider</label>
          <select id="f-provider" value={filter.provider} onChange={(e) => setFilter({ ...filter, provider: e.target.value })} className="rounded-xl border border-neutral-300 px-2 py-1">
            <option value="">All providers</option><option value="gemini">Gemini</option><option value="groq">Groq</option><option value="openrouter">OpenRouter</option><option value="fallback">Only fallbacks</option>
          </select>
        </div>
      }>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs text-neutral-600">
              <tr><th className="py-2 pr-3 font-normal">When</th><th className="pr-3 font-normal">Who / asked</th><th className="pr-3 font-normal">Answered by</th><th className="pr-3 font-normal">Attempts</th><th className="pr-3 font-normal">Tools</th><th className="pr-3 font-normal">Time</th><th className="font-normal">Outcome</th></tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 align-top">
              {turns.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap py-2 pr-3 text-neutral-600">{when(t.created_at)}<br /><span className="text-xs">{t.channel}</span></td>
                  <td className="max-w-xs pr-3">
                    <Link to={`/admin/conversations/${t.conversation_id}`} className="font-medium hover:underline">{t.username ?? 'guest'}</Link>
                    <p className="line-clamp-2 text-neutral-600">{t.asked}</p>
                    {t.upset && <Chip tone="red">upset</Chip>}
                  </td>
                  <td className="pr-3">{t.provider ? <>{t.provider}<br /><span className="text-xs text-neutral-600">{t.model}</span></> : '—'}</td>
                  <td className="pr-3">
                    <Attempts attempts={t.attempts} />
                    {t.fallback_reason && <p className="mt-1 text-xs text-amber-800">fell back: {t.fallback_reason}</p>}
                  </td>
                  <td className="pr-3 text-xs text-neutral-600">{t.tools.join(', ') || '—'}</td>
                  <td className="whitespace-nowrap pr-3">{t.latency_ms ? `${(t.latency_ms / 1000).toFixed(1)} s` : '—'}</td>
                  <td><Chip tone={outcomeTone(t.outcome)}>{t.outcome}</Chip></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!turns.length && !loading && <p className="py-4 text-sm text-neutral-600">Nothing here yet.</p>}
        {more && turns.length > 0 && <button onClick={() => void older()} disabled={loading} className={`${btn} mt-3`}>{loading ? 'Loading…' : 'Older'}</button>}
      </Card>
    </div>
  )
}

export function Attempts({ attempts }: { attempts: Attempt[] }) {
  return (
    <ol className="space-y-0.5 text-xs">
      {attempts.map((a, i) => (
        <li key={i} title={a.detail} className={a.ok ? 'text-emerald-800' : 'text-red-800'}>
          {a.ok ? '✓' : '✗'} {a.model}{a.ms ? ` · ${(a.ms / 1000).toFixed(1)} s` : ''}{a.error ? ` · ${a.error}` : ''}
        </li>
      ))}
    </ol>
  )
}

function Stat({ label, value, note }: { label: string; value: string | number; note: string }) {
  return (
    <div className="rounded-[20px] border border-neutral-200 bg-white p-4">
      <p className="text-xs text-neutral-600">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      <p className="text-xs text-neutral-600">{note}</p>
    </div>
  )
}
