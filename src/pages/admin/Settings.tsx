// /admin/settings: the AI switches (for showing off the fallback chain), restocking and the demo reset.
import { useState } from 'react'
import { api, ApiError } from '../../lib/api.ts'
import { useApi } from '../../lib/useApi.ts'
import { btn, btnDark, when } from './format.ts'
import { Card } from './ui.tsx'
import { useTitle } from '../../lib/title.ts'

interface Ai { force: string | null; simulateDown: string[] }
interface Data { ai: Ai; updatedAt: string | null; cooling: { provider: string; model: string; until: string }[]; providers: { id: string; label: string; models: string[]; hasKey: boolean }[] }

export function Settings() {
  useTitle('Settings · Admin')
  const { data, error, refetch } = useApi<Data>('admin/settings')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  if (error) return <p className="text-red-700">{error.message}</p>
  if (!data) return <p className="text-neutral-500">Loading…</p>
  const ai = data.ai

  async function run(fn: () => Promise<string>) {
    setBusy(true)
    setNote('')
    try {
      setNote(await fn())
      refetch()
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }
  const save = (next: Ai) => run(async () => {
    await api('admin/settings', { method: 'PUT', body: next })
    return 'Saved. The next chat message uses it.'
  })

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card title="Which AI answers">
        <p className="mb-3 text-sm text-neutral-600">Normally Sylvie tries Gemini, then Groq, then OpenRouter. Use these to show the fallback working; every reply&apos;s attempts are in the call log.</p>
        <fieldset className="min-w-0 space-y-2 text-sm">
          <legend className="mb-1 font-medium">Only use</legend>
          <label className="flex items-center gap-2"><input type="radio" name="force" checked={!ai.force} disabled={busy} onChange={() => void save({ ...ai, force: null })} /> The normal chain</label>
          {data.providers.map((p) => (
            <label key={p.id} className="flex items-center gap-2">
              <input type="radio" name="force" checked={ai.force === p.id} disabled={busy || !p.hasKey} onChange={() => void save({ ...ai, force: p.id })} />
              {p.label} <span className="text-xs text-neutral-500">{p.models.join(', ')}{p.hasKey ? '' : ' · no API key set'}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="min-w-0 mt-4 space-y-2 text-sm">
          <legend className="mb-1 font-medium">Pretend out of quota</legend>
          {data.providers.map((p) => (
            <label key={p.id} className="flex items-center gap-2">
              <input type="checkbox" checked={ai.simulateDown.includes(p.id)} disabled={busy}
                onChange={(e) => void save({ ...ai, simulateDown: e.target.checked ? [...ai.simulateDown, p.id] : ai.simulateDown.filter((x) => x !== p.id) })} />
              {p.label}
            </label>
          ))}
          <p className="text-xs text-neutral-500">If every provider is out, customers see &quot;our assistants are busy&quot; and a ticket is raised for them.</p>
        </fieldset>
        {(ai.force || ai.simulateDown.length > 0) && <button disabled={busy} onClick={() => void save({ force: null, simulateDown: [] })} className={`${btnDark} mt-4`}>Back to normal</button>}
      </Card>
      <Card title="Out of free quota">
        {data.cooling.length === 0 ? <p className="text-sm text-neutral-600">Every model is available.</p> : (
          <ul className="space-y-1 text-sm">
            {data.cooling.map((c) => <li key={`${c.provider}:${c.model}`}><span className="text-neutral-500">{c.provider}</span> {c.model}: skipped until {when(c.until)}</li>)}
          </ul>
        )}
        <p className="mt-2 text-xs text-neutral-500">When a model says its free quota is used up, Sylvie skips it until the quota resets (Gemini: midnight in California), instead of asking it first on every reply.</p>
      </Card>
      <Card title="Stock">
        <p className="mb-3 text-sm text-neutral-600">Puts every product from the seed shops back to its starting stock (real sellers set their own). The nightly reset does this too.</p>
        <button disabled={busy} onClick={() => void run(async () => {
          const r = await api<{ restocked: number }>('admin/restock', { method: 'POST', body: {} })
          return r.restocked ? `Restocked ${r.restocked} variants.` : 'Everything was already in stock.'
        })} className={btn}>Restock everything</button>
      </Card>
      <Card title="Demo accounts">
        <p className="mb-3 text-sm text-neutral-600">Every night at 3 am IST, Priya, Rahul and Ananya go back to how they started: their orders, chats, tickets, notes, reviews, photos and listings are replaced with the originals, and seed stock is topped up. Real accounts aren&apos;t touched.</p>
        <button disabled={busy} onClick={() => void run(async () => {
          const r = await api<{ orders: number; conversations: number; photosDeleted: number; restocked: number }>('admin/reset-demo', { method: 'POST', body: {} })
          return `Demo accounts reset (${r.orders} orders, ${r.conversations} chats${r.photosDeleted ? `, ${r.photosDeleted} photos deleted` : ''}); ${r.restocked} variants restocked.`
        })} className={btn}>Reset them now</button>
      </Card>
      {note && <p role="status" className="text-sm text-neutral-700 lg:col-span-2">{note}</p>}
    </div>
  )
}
