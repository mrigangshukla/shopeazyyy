// /admin/settings: the AI switches (for showing off the fallback chain) and restocking.
import { useState } from 'react'
import { api, ApiError } from '../../lib/api.ts'
import { useApi } from '../../lib/useApi.ts'
import { btn, btnDark } from './format.ts'
import { Card } from './ui.tsx'

interface Ai { force: string | null; simulateDown: string[] }
interface Data { ai: Ai; updatedAt: string | null; providers: { id: string; label: string; models: string[]; hasKey: boolean }[] }

export function Settings() {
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
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Which AI answers">
        <p className="mb-3 text-sm text-neutral-600">Normally Sylvie tries Gemini, then Groq, then OpenRouter. Use these to show the fallback working; every reply&apos;s attempts are in the call log.</p>
        <fieldset className="space-y-2 text-sm">
          <legend className="mb-1 font-medium">Only use</legend>
          <label className="flex items-center gap-2"><input type="radio" name="force" checked={!ai.force} disabled={busy} onChange={() => void save({ ...ai, force: null })} /> The normal chain</label>
          {data.providers.map((p) => (
            <label key={p.id} className="flex items-center gap-2">
              <input type="radio" name="force" checked={ai.force === p.id} disabled={busy || !p.hasKey} onChange={() => void save({ ...ai, force: p.id })} />
              {p.label} <span className="text-xs text-neutral-500">{p.models.join(', ')}{p.hasKey ? '' : ' · no API key set'}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="mt-4 space-y-2 text-sm">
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
      <Card title="Stock">
        <p className="mb-3 text-sm text-neutral-600">Puts every product variant back to its starting stock (the nightly reset will do this too).</p>
        <button disabled={busy} onClick={() => void run(async () => {
          const r = await api<{ restocked: number }>('admin/restock', { method: 'POST', body: {} })
          return r.restocked ? `Restocked ${r.restocked} variants.` : 'Everything was already in stock.'
        })} className={btn}>Restock everything</button>
      </Card>
      {note && <p role="status" className="text-sm text-neutral-700 lg:col-span-2">{note}</p>}
    </div>
  )
}
