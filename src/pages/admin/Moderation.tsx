// /admin/moderation: photos customers reported (three reports take one down automatically), and
// listings, which can be hidden from the store or shown again.
import { useState } from 'react'
import { api, ApiError } from '../../lib/api.ts'
import { useApi } from '../../lib/useApi.ts'
import { btn, btnDark, when } from './format.ts'
import { Card, Chip } from './ui.tsx'
import { useTitle } from '../../lib/title.ts'

interface Photo { id: string; kind: string; url: string; reports: number; hidden: boolean; created_at: string; username: string | null; reasons: string[] | null }
interface Listing { id: string; name: string; slug: string; image: string; price: number; hidden: boolean; paused: boolean; seller: string; is_seed: boolean }

const KIND: Record<string, string> = { listing: 'listing photo', review: 'review photo', avatar: 'profile picture', seller_logo: 'shop logo', chat: 'chat photo', return_proof: 'return photo' }

function Photos() {
  const { data, error, refetch } = useApi<{ uploads: Photo[] }>('admin/moderation')
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  async function act(id: string, what: 'delete' | 'keep') {
    setBusy(id)
    setProblem('')
    try {
      await api(`admin/uploads/${id}/${what}`, { method: 'POST', body: {} })
      refetch()
    } catch (err) {
      setProblem(err instanceof ApiError ? err.message : 'Could not do that.')
    } finally {
      setBusy(null)
    }
  }
  return (
    <Card title="Reported photos">
      {error && <p className="text-red-700">{error.message}</p>}
      {problem && <p role="alert" className="mb-2 text-sm text-red-700">{problem}</p>}
      {data && !data.uploads.length && <p className="text-sm text-neutral-500">Nothing reported.</p>}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data?.uploads.map((p) => (
          <li key={p.id} className="flex gap-3 rounded-lg border border-neutral-200 p-2">
            <img src={p.url} alt="" className={`h-24 w-24 shrink-0 rounded-md bg-neutral-100 object-cover ${p.hidden ? 'opacity-60' : ''}`} />
            <div className="min-w-0 flex-1 space-y-1 text-sm">
              <div className="flex flex-wrap gap-1">{p.hidden ? <Chip tone="red">taken down</Chip> : <Chip tone="amber">{p.reports} report{p.reports === 1 ? '' : 's'}</Chip>}<Chip>{KIND[p.kind] ?? p.kind}</Chip></div>
              <p className="text-xs text-neutral-500">{p.username ?? 'deleted user'} · {when(p.created_at)}</p>
              {p.reasons?.length ? <p className="truncate text-xs" title={p.reasons.join(' · ')}>“{p.reasons.join('” · “')}”</p> : null}
              <div className="flex gap-2 pt-1">
                <button disabled={busy === p.id} onClick={() => void act(p.id, 'delete')} className={btnDark}>Delete</button>
                {!p.hidden && <button disabled={busy === p.id} onClick={() => void act(p.id, 'keep')} className={btn}>Keep</button>}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-neutral-500">Delete removes the file for good. Keep clears its reports. A photo with three reports is taken down at once and waits here.</p>
    </Card>
  )
}

function Listings() {
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const { data, error, refetch } = useApi<{ listings: Listing[] }>(`admin/listings?q=${encodeURIComponent(search)}`)
  const [busy, setBusy] = useState<string | null>(null)
  async function toggle(l: Listing) {
    setBusy(l.id)
    try {
      await api(`admin/listings/${l.id}`, { method: 'POST', body: { hidden: !l.hidden } })
      refetch()
    } finally {
      setBusy(null)
    }
  }
  return (
    <Card title="Listings" action={
      <form onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()) }} className="flex gap-2">
        <label htmlFor="ls-q" className="sr-only">Search listings</label>
        <input id="ls-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Product, shop or ID" className="w-48 rounded-lg border border-neutral-300 px-2 py-1 text-sm" />
        <button className={btn}>Search</button>
      </form>
    }>
      {error && <p className="text-red-700">{error.message}</p>}
      <p className="mb-2 text-xs text-neutral-500">{search ? `Results for “${search}”.` : 'Customers’ own listings, and anything hidden. Search to find a catalogue product.'}</p>
      {data && !data.listings.length && <p className="text-sm text-neutral-500">No listings.</p>}
      <ul className="divide-y divide-neutral-100">
        {data?.listings.map((l) => (
          <li key={l.id} className="flex items-center gap-3 py-2 text-sm">
            <img src={l.image} alt="" className="h-10 w-10 shrink-0 rounded bg-neutral-100 object-cover" />
            <a href={`/p/${l.slug}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">{l.name}</a>
            <span className="hidden w-40 truncate text-xs text-neutral-500 sm:block">{l.seller}{l.is_seed ? '' : ' (customer)'}</span>
            {l.hidden ? <Chip tone="red">hidden</Chip> : l.paused ? <Chip>paused by seller</Chip> : <Chip tone="green">listed</Chip>}
            <button disabled={busy === l.id} onClick={() => void toggle(l)} className={`${btn} w-16`}>{l.hidden ? 'Show' : 'Hide'}</button>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function Moderation() {
  useTitle('Moderation · Admin')
  return (
    <div className="space-y-6">
      <h1 className="font-serif text-2xl">Moderation</h1>
      <Photos />
      <Listings />
    </div>
  )
}
