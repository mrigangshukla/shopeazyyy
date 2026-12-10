// /account/sylvie: "What Sylvie knows about me". Shows the persona Sylvie reads at the start of
// every chat and the chats she recalls; the customer can correct it, pause learning, or clear it.
import { useState, type ReactNode } from 'react'
import { Link, Navigate } from 'react-router'
import { emptyPersona, LIST_MAX, type PersonaData } from '../../shared/persona.ts'
import { useAuth } from '../auth/context.ts'
import { api, ApiError } from '../lib/api.ts'
import { formatINR } from '../lib/format.ts'
import { date } from '../lib/orders.ts'
import { useApi } from '../lib/useApi.ts'
import { useTitle } from '../lib/title.ts'

interface PersonaResponse { persona: PersonaData | null; updatedAt: string | null; learning: boolean; recent: { channel: string; summary: string; at: string }[] }

const input = 'rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm'

export function SylvieKnows() {
  useTitle('What Sylvie knows about you')
  const { user, loading: authLoading } = useAuth()
  const { data, error, refetch } = useApi<PersonaResponse>(user ? 'persona' : null)
  // Kept here: the editor below starts afresh after each save, and the note must survive that.
  const [message, setMessage] = useState('')
  if (authLoading) return null
  if (!user) return <Navigate to="/signin?next=/account/sylvie" replace />
  if (error) return <p className="mx-auto max-w-3xl px-4 py-16 text-red-700">{error.message}</p>
  if (!data) return <div className="mx-auto max-w-3xl px-4 py-16 text-neutral-500">Loading…</div>
  // Remount the editor when saved data changes, so it starts from what the server has.
  return <Editor key={`${data.updatedAt}-${data.learning}-${data.recent.length}`} data={data} onSaved={refetch} message={message} setMessage={setMessage} />
}

function Editor({ data, onSaved, message, setMessage }: { data: PersonaResponse; onSaved: () => void; message: string; setMessage: (m: string) => void }) {
  const [p, setP] = useState<PersonaData>(() => data.persona ?? emptyPersona())
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  const edit = (f: (draft: PersonaData) => void) => {
    const next = structuredClone(p)
    f(next)
    setP(next)
    setDirty(true)
    setMessage('')
  }

  async function send(method: 'PUT' | 'DELETE', body?: unknown, done = 'Saved.') {
    setBusy(true)
    setMessage('')
    try {
      await api('persona', { method, body })
      setMessage(done)
      onSaved()
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const s = p.shopping
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <Link to="/account" className="text-sm text-neutral-600 hover:text-ink">← Your account</Link>
      <h1 className="mt-3 font-serif text-4xl">What Sylvie knows about you</h1>
      <p className="mt-3 text-sm text-neutral-600">
        Sylvie reads these notes at the start of every chat, to suggest things in your size and taste and to reply the way you like.
        She updates them from your chats about 10 minutes after one ends. Nothing about health, religion, caste, politics, money troubles or ID details is kept.
      </p>
      {!data.persona && <p className="mt-4 rounded-xl bg-mist p-4 text-sm">Sylvie doesn&apos;t know anything about you yet.</p>}

      <label className="mt-6 flex items-start gap-3 rounded-xl border border-neutral-200 p-4 text-sm">
        <input type="checkbox" className="mt-0.5" checked={data.learning} disabled={busy}
          onChange={(e) => send('PUT', { learning: e.target.checked }, e.target.checked ? 'Sylvie will learn from your next chats.' : 'Sylvie will no longer learn from your chats.')} />
        <span><strong className="font-medium">Let Sylvie learn from my chats.</strong> Turn this off and she keeps the notes below but adds nothing new.</span>
      </label>

      <Section title="Shopping">
        <Field label="Sizes">
          <Sizes sizes={s.sizes} onChange={(sizes) => edit((d) => { d.shopping.sizes = sizes })} />
        </Field>
        <Chips label="Favourite colours" items={s.favourite_colors} max={LIST_MAX.colors} onChange={(v) => edit((d) => { d.shopping.favourite_colors = v })} />
        <Chips label="Favourite categories" items={s.favourite_categories} max={LIST_MAX.categories} onChange={(v) => edit((d) => { d.shopping.favourite_categories = v })} />
        <Chips label="Favourite brands" items={s.favourite_brands} max={LIST_MAX.brands} onChange={(v) => edit((d) => { d.shopping.favourite_brands = v })} />
        <Chips label="Style notes" items={s.style_notes} max={LIST_MAX.notes} onChange={(v) => edit((d) => { d.shopping.style_notes = v })} />
        <Field label="Usual budget per item" htmlFor="budget">
          <div className="flex items-center gap-2">
            <span className="text-sm">₹</span>
            <input id="budget" type="number" min={0} max={1000000} step={100} className={`${input} w-36`} value={s.usual_budget || ''}
              onChange={(e) => edit((d) => { d.shopping.usual_budget = Math.max(0, Math.min(1_000_000, Math.round(Number(e.target.value) || 0))) })} />
            {s.usual_budget > 0 && <span className="text-xs text-neutral-500">about {formatINR(s.usual_budget)}</span>}
          </div>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.gifting} onChange={(e) => edit((d) => { d.shopping.gifting = e.target.checked })} />
          Often buys gifts
        </label>
      </Section>

      <Section title="How you like to talk">
        <Select id="lang" label="Language" value={p.communication.language} options={{ english: 'English', hinglish: 'Hinglish' }}
          onChange={(v) => edit((d) => { d.communication.language = v as PersonaData['communication']['language'] })} />
        <Select id="len" label="Replies" value={p.communication.reply_length} options={{ short: 'Short', detailed: 'Detailed' }}
          onChange={(v) => edit((d) => { d.communication.reply_length = v as PersonaData['communication']['reply_length'] })} />
        <Select id="chan" label="Prefers" value={p.communication.preferred_channel} options={{ chat: 'Chat', voice: 'Voice calls' }}
          onChange={(v) => edit((d) => { d.communication.preferred_channel = v as PersonaData['communication']['preferred_channel'] })} />
        <p className="text-xs text-neutral-500">Sylvie always answers in the language of your latest message.</p>
      </Section>

      <Section title="Past help">
        <Chips label="Past issues" items={p.support.past_issues} max={LIST_MAX.issues} onChange={(v) => edit((d) => { d.support.past_issues = v })} />
        <Chips label="Things that annoyed you" items={p.support.frustration_flags} max={LIST_MAX.flags} onChange={(v) => edit((d) => { d.support.frustration_flags = v })} />
        <Select id="sat" label="How things have gone" value={p.support.satisfaction} options={{ happy: 'Happy', neutral: 'Neutral', unhappy: 'Unhappy' }}
          onChange={(v) => edit((d) => { d.support.satisfaction = v as PersonaData['support']['satisfaction'] })} />
      </Section>

      <div className="sticky bottom-0 mt-6 flex flex-wrap items-center gap-3 border-t border-neutral-200 bg-white py-4">
        <button disabled={!dirty || busy} onClick={() => send('PUT', { persona: p })} className="rounded-full bg-ink px-5 py-2 text-sm font-medium text-white disabled:opacity-40">
          {busy ? 'Saving…' : 'Save changes'}
        </button>
        {dirty && <button onClick={() => { setP(data.persona ?? emptyPersona()); setDirty(false) }} className="text-sm underline">Undo changes</button>}
        <p role="status" className="text-sm text-neutral-600">{message}</p>
      </div>

      <Section title="Chats Sylvie remembers">
        {data.recent.length ? (
          <ul className="space-y-2 text-sm">
            {data.recent.map((r) => (
              <li key={r.at} className="rounded-xl bg-mist p-3"><span className="text-xs text-neutral-500">{date(r.at)} · {r.channel === 'voice' ? 'call' : r.channel}</span><br />{r.summary}</li>
            ))}
          </ul>
        ) : <p className="text-sm text-neutral-600">None yet.</p>}
      </Section>

      <Section title="Clear everything">
        <p className="text-sm text-neutral-600">Deletes these notes and the summaries of your past chats. Sylvie starts fresh; past chats are not read again.</p>
        {confirmClear ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium">This can&apos;t be undone. Clear it?</span>
            <button disabled={busy} onClick={() => { setConfirmClear(false); void send('DELETE', undefined, 'Cleared. Sylvie has forgotten what she knew.') }} className="rounded-full bg-red-700 px-4 py-2 text-sm font-medium text-white">Yes, clear it</button>
            <button onClick={() => setConfirmClear(false)} className="text-sm underline">Keep it</button>
          </div>
        ) : (
          <button onClick={() => setConfirmClear(true)} className="rounded-full border border-red-300 px-4 py-2 text-sm text-red-800">Clear what Sylvie knows</button>
        )}
      </Section>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 space-y-4 border-t border-neutral-200 pt-6">
      <h2 className="text-lg font-medium">{title}</h2>
      {children}
    </section>
  )
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div>
      {htmlFor ? <label htmlFor={htmlFor} className="block text-sm font-medium">{label}</label> : <p className="text-sm font-medium">{label}</p>}
      <div className="mt-1.5">{children}</div>
    </div>
  )
}

function Select({ id, label, value, options, onChange }: { id: string; label: string; value: string; options: Record<string, string>; onChange: (v: string) => void }) {
  return (
    <Field label={label} htmlFor={id}>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={input}>
        {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </Field>
  )
}

function Chips({ label, items, max, onChange }: { label: string; items: string[]; max: number; onChange: (items: string[]) => void }) {
  const [text, setText] = useState('')
  const id = `add-${label.toLowerCase().replace(/\W+/g, '-')}`
  const add = () => {
    const t = text.trim().slice(0, 160)
    if (t && !items.some((i) => i.toLowerCase() === t.toLowerCase())) onChange([t, ...items].slice(0, max))
    setText('')
  }
  return (
    <Field label={label}>
      <ul className="flex flex-wrap gap-2">
        {items.map((i) => (
          <li key={i} className="flex items-center gap-1 rounded-full bg-mist py-1 pl-3 pr-1 text-sm">
            {i}
            <button type="button" aria-label={`Remove ${i}`} onClick={() => onChange(items.filter((x) => x !== i))} className="rounded-full px-1.5 text-neutral-500 hover:bg-white hover:text-ink">×</button>
          </li>
        ))}
        {!items.length && <li className="text-sm text-neutral-500">Nothing yet.</li>}
      </ul>
      {items.length < max && (
        <div className="mt-2 flex gap-2">
          <label htmlFor={id} className="sr-only">Add to {label.toLowerCase()}</label>
          <input id={id} value={text} maxLength={160} onChange={(e) => setText(e.target.value)} placeholder="Add…"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} className={`${input} w-56`} />
          <button type="button" onClick={add} disabled={!text.trim()} className="rounded-full border border-neutral-300 px-3 text-sm disabled:opacity-40">Add</button>
        </div>
      )}
    </Field>
  )
}

function Sizes({ sizes, onChange }: { sizes: Record<string, string>; onChange: (s: Record<string, string>) => void }) {
  const [kind, setKind] = useState('')
  const [size, setSize] = useState('')
  const entries = Object.entries(sizes)
  return (
    <div>
      <ul className="flex flex-wrap gap-2">
        {entries.map(([k, v]) => (
          <li key={k} className="flex items-center gap-1 rounded-full bg-mist py-1 pl-3 pr-1 text-sm">
            <span className="capitalize">{k}:</span> {v}
            <button type="button" aria-label={`Remove ${k} size`} onClick={() => { const n = { ...sizes }; delete n[k]; onChange(n) }} className="rounded-full px-1.5 text-neutral-500 hover:bg-white hover:text-ink">×</button>
          </li>
        ))}
        {!entries.length && <li className="text-sm text-neutral-500">Nothing yet.</li>}
      </ul>
      {entries.length < 8 && (
        <div className="mt-2 flex flex-wrap gap-2">
          <label htmlFor="size-kind" className="sr-only">What the size is for</label>
          <input id="size-kind" value={kind} maxLength={30} onChange={(e) => setKind(e.target.value)} placeholder="e.g. shoes" className={`${input} w-32`} />
          <label htmlFor="size-value" className="sr-only">Size</label>
          <input id="size-value" value={size} maxLength={20} onChange={(e) => setSize(e.target.value)} placeholder="e.g. UK 9" className={`${input} w-28`} />
          <button type="button" disabled={!kind.trim() || !size.trim()} onClick={() => { onChange({ ...sizes, [kind.trim().toLowerCase()]: size.trim() }); setKind(''); setSize('') }}
            className="rounded-full border border-neutral-300 px-3 text-sm disabled:opacity-40">Add</button>
        </div>
      )}
    </div>
  )
}
