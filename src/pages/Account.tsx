import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { sized } from '../../shared/images.ts'
import { useAuth } from '../auth/context.ts'
import { Button, Field, FormError } from '../components/Field.tsx'
import { ImagePicker } from '../components/ImagePicker.tsx'
import { api, ApiError } from '../lib/api.ts'
import { formatINR } from '../lib/format.ts'
import { useTitle } from '../lib/title.ts'

export function Account() {
  useTitle('Your account')
  const { user, loading, signOut } = useAuth()
  const navigate = useNavigate()
  if (loading) return <div className="mx-auto max-w-3xl px-4 py-16 text-neutral-500">Loading…</div>
  if (!user) return <Navigate to="/signin?next=/account" replace />

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-saffron-ink">Your account</p>
          <h1 className="mt-2 font-display text-4xl font-light">Hi, {user.name?.split(' ')[0] ?? user.username}</h1>
        </div>
        <Button
          variant="secondary"
          onClick={async () => {
            await signOut()
            navigate('/')
          }}
        >
          Sign out
        </Button>
      </div>

      {user.isDemo && (
        <p className="mt-6 rounded-lg border border-saffron/40 bg-saffron/10 px-4 py-3 text-sm">
          You're using a shared demo account. Anything you do here is reset every night at 3 am IST, and the password and account can't be changed.
        </p>
      )}

      <nav className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Your orders, tickets and Sylvie">
        <Link to="/orders" className="rounded-2xl border border-neutral-200 p-5 hover:border-ink">
          <p className="font-medium">My orders</p>
          <p className="mt-1 text-sm text-neutral-600">Track orders, see refunds and download invoices.</p>
        </Link>
        <Link to="/tickets" className="rounded-2xl border border-neutral-200 p-5 hover:border-ink">
          <p className="font-medium">My tickets</p>
          <p className="mt-1 text-sm text-neutral-600">Replies from our team when Sylvie handed something over.</p>
        </Link>
        <Link to="/account/sylvie" className="rounded-2xl border border-neutral-200 p-5 hover:border-ink sm:col-span-2">
          <p className="font-medium">What Sylvie knows about you</p>
          <p className="mt-1 text-sm text-neutral-600">Your sizes, taste and past chats as Sylvie remembers them. Correct them, pause learning, or clear them.</p>
        </Link>
      </nav>

      <ProfilePicture />

      <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-mist p-6">
        <div>
          <h2 className="text-lg font-medium">Sell on ShopEazyyy</h2>
          <p className="mt-1 text-sm text-neutral-600">Open your own shop, list products and see your orders and earnings.</p>
        </div>
        <Link to="/sell" className="rounded-lg bg-ink px-4 py-2.5 text-sm font-medium text-paper hover:bg-charcoal">
          Seller dashboard
        </Link>
      </section>

      <section className="mt-6 rounded-2xl border border-neutral-200 p-6">
        <h2 className="text-lg font-medium">Details</h2>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <Item label="Username" value={user.username} />
          <Item label="Email" value={user.email} />
          <Item label="Name" value={user.name ?? 'Not added'} />
          <Item label="Mobile" value={user.phone ?? 'Not added'} />
          <Item label="Store wallet" value={formatINR(user.walletBalance)} />
          <Item label="Member since" value={new Date(user.createdAt).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })} />
        </dl>
      </section>

      {!user.isDemo && (
        <>
          <ChangePassword />
          <DeleteAccount />
        </>
      )}
    </div>
  )
}

function ProfilePicture() {
  const { user, setUser } = useAuth()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  if (!user) return null

  const save = async (urls: string[]) => {
    setBusy(true)
    setError(undefined)
    try {
      const r = await api<{ user: NonNullable<typeof user> }>('uploads/avatar', { body: { url: urls[0] ?? null } })
      setUser(r.user)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-10 flex flex-wrap items-start gap-6 rounded-2xl border border-neutral-200 p-6" aria-labelledby="pic-h">
      {user.avatar ? (
        <img src={sized(user.avatar, 192)} alt="Your profile picture" className="h-24 w-24 rounded-full bg-mist object-cover" />
      ) : (
        <span className="grid h-24 w-24 place-items-center rounded-full bg-ink font-display text-4xl uppercase text-paper" aria-hidden>
          {(user.name ?? user.username).charAt(0)}
        </span>
      )}
      <div className="flex-1">
        <h2 id="pic-h" className="text-lg font-medium">
          Profile picture
        </h2>
        <p className="mt-1 text-sm text-neutral-600">Shown in the header. Optional.</p>
        <div className="mt-3" aria-busy={busy}>
          <ImagePicker kind="avatar" label="Choose a photo" max={1} value={user.avatar ? [user.avatar] : []} onChange={save} error={error} />
        </div>
      </div>
    </section>
  )
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-neutral-500">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  )
}

function ChangePassword() {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<ApiError | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setDone(false)
    try {
      await api('auth/password', { body: { current, password } })
      setDone(true)
      setCurrent('')
      setPassword('')
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'Something went wrong.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-neutral-200 p-6">
      <h2 className="text-lg font-medium">Change password</h2>
      <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
        <FormError message={error && !Object.keys(error.fields).length ? error.message : undefined} />
        {done && <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">Password changed. You've been signed out on your other devices.</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} error={error?.fields.current} />
          <Field label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error?.fields.password} hint="At least 8 characters." />
        </div>
        <Button type="submit" loading={busy}>
          Update password
        </Button>
      </form>
    </section>
  )
}

function DeleteAccount() {
  const { setUser } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<ApiError | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api('auth/delete', { body: { password } })
      setUser(null)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError(0, 'Something went wrong.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-red-200 p-6">
      <h2 className="text-lg font-medium">Delete account</h2>
      <p className="mt-2 text-sm text-neutral-600">This permanently deletes your account, orders, reviews, chats with Sylvie and everything she knows about you. It can't be undone.</p>
      {open ? (
        <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
          <FormError message={error && !Object.keys(error.fields).length ? error.message : undefined} />
          <Field label="Enter your password to confirm" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={error?.fields.password} className="max-w-sm" />
          <div className="flex gap-3">
            <Button type="submit" variant="danger" loading={busy}>
              Delete my account forever
            </Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="secondary" className="mt-4 border-red-300! text-red-700!" onClick={() => setOpen(true)}>
          Delete my account
        </Button>
      )}
    </section>
  )
}
