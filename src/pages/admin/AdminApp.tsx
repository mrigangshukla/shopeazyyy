// /admin: the store admin's pages, behind the shared admin password. Loaded only when opened.
import { useEffect, useState, type FormEvent } from 'react'
import { NavLink, Route, Routes } from 'react-router'
import { api, ApiError } from '../../lib/api.ts'
import { useApi } from '../../lib/useApi.ts'
import { HEARTBEAT_MS } from '../../../shared/live.ts'
import { Analytics } from './Analytics.tsx'
import { Calls } from './Calls.tsx'
import { Customer, Customers } from './Customers.tsx'
import { Live } from './Live.tsx'
import { Moderation } from './Moderation.tsx'
import { ProviderReport } from './ProviderReport.tsx'
import { Replay } from './Replay.tsx'
import { Settings } from './Settings.tsx'
import { AdminTicket, AdminTickets } from './AdminTickets.tsx'
import { btnDark } from './format.ts'

export default function AdminApp() {
  const { data, error, loading, refetch } = useApi<{ admin: boolean }>('admin/me')
  const signedIn = Boolean(data)
  // Tells the store someone is here, so "Talk to a person" in the chat can reach the Live tab.
  useEffect(() => {
    if (!signedIn) return
    const beat = () => void api('admin/presence', { body: {} }).catch(() => {})
    beat()
    const t = setInterval(beat, HEARTBEAT_MS)
    return () => clearInterval(t)
  }, [signedIn])
  if (loading && !data && !error) return <p className="p-8 text-neutral-600">Loading…</p>
  if (!data) return error?.status === 401 ? <SignIn onDone={refetch} /> : <p className="p-8 text-red-700">{error?.message}</p>

  const tab = ({ isActive }: { isActive: boolean }) => `rounded-full px-3.5 py-1.5 text-sm ${isActive ? 'bg-ink text-white' : 'hover:bg-neutral-100'}`
  return (
    <div className="min-h-screen bg-mist text-ink">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-3">
          <span className="mr-4 text-lg"><span className="heavy">ShopEazyyy</span> admin</span>
          <nav className="flex flex-wrap gap-1" aria-label="Admin">
            <NavLink to="/admin" end className={tab}>Calls</NavLink>
            <NavLink to="/admin/live" className={tab}>Live</NavLink>
            <NavLink to="/admin/tickets" className={tab}>Tickets</NavLink>
            <NavLink to="/admin/customers" className={tab}>Customers</NavLink>
            <NavLink to="/admin/analytics" className={tab}>Analytics</NavLink>
            <NavLink to="/admin/moderation" className={tab}>Moderation</NavLink>
            <NavLink to="/admin/providers" className={tab}>Provider report</NavLink>
            <NavLink to="/admin/settings" className={tab}>Switches & stock</NavLink>
          </nav>
          <span className="flex-1" />
          <a href="/" className="text-sm text-neutral-600 hover:text-ink">Store</a>
          <button onClick={() => void api('admin/logout', { method: 'POST', body: {} }).finally(refetch)} className="text-sm text-neutral-600 hover:text-ink">Sign out</button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        <Routes>
          <Route index element={<Calls />} />
          <Route path="conversations/:id" element={<Replay />} />
          <Route path="live" element={<Live />} />
          <Route path="live/:id" element={<Live />} />
          <Route path="tickets" element={<AdminTickets />} />
          <Route path="tickets/:id" element={<AdminTicket />} />
          <Route path="customers" element={<Customers />} />
          <Route path="customers/:id" element={<Customer />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="moderation" element={<Moderation />} />
          <Route path="providers" element={<ProviderReport />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<p>Not found.</p>} />
        </Routes>
      </main>
    </div>
  )
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api('admin/login', { method: 'POST', body: { password } })
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.')
      setBusy(false)
    }
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-mist px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-[20px] border border-neutral-200 bg-white p-6">
        <h1 className="text-2xl font-bold">Admin sign-in</h1>
        <div>
          <label htmlFor="admin-pw" className="block text-sm font-medium">Admin password</label>
          <input id="admin-pw" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-full border border-neutral-300 px-4 py-2" />
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button disabled={busy || !password} className={`${btnDark} w-full py-2`}>{busy ? 'Checking…' : 'Sign in'}</button>
        <a href="/" className="block text-center text-sm text-neutral-600 hover:text-ink">Back to the store</a>
      </form>
    </div>
  )
}
